'use strict';
/*
 * MESIN: menjalankan kode Apps Script lama Dasbor Imam (folder gas/) di Node.js.
 * Data milik dasbor (akun, sesi) ada di DATABASE_URL; data aplikasi lain dibaca
 * (BACA SAJA) lewat lib/sumber.js.
 *
 * Cara kerja singkat:
 *  1. Data lembar (sheet) disimpan di memori server dan hanya diperbarui bila
 *     berubah di database (hemat kuota transfer Neon).
 *  2. Fungsi dijalankan. Bila fungsi hanya MEMBACA, hasilnya langsung dikirim.
 *  3. Bila fungsi MENULIS, fungsi dijalankan ulang di dalam transaksi database
 *     yang dikunci (satu penulis pada satu waktu), lalu semua perubahan disimpan
 *     sekaligus. Jadi tidak ada data yang saling timpa.
 */
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db } = require('./db');
const { sisipkanShim } = require('./shim');
const sumber = require('./sumber');

process.env.TZ = process.env.ZONA_WAKTU || 'Asia/Jakarta';
const TZ = process.env.ZONA_WAKTU || 'Asia/Jakarta';
const AKAR = path.join(__dirname, '..');

// ---------------------------------------------------------------------
// Sumber kode (dibaca sekali per server)
// ---------------------------------------------------------------------
const URUTAN_GS = ['Code.gs', 'SSO_Portal.gs'];
function daftarGs() {
  const ada = fs.readdirSync(path.join(AKAR, 'gas')).filter((f) => /\.gs$/.test(f));
  const lain = ada.filter((f) => URUTAN_GS.indexOf(f) < 0 && f !== 'zz_vercel.gs').sort();
  return URUTAN_GS.filter((f) => ada.indexOf(f) >= 0).concat(lain, ada.indexOf('zz_vercel.gs') >= 0 ? ['zz_vercel.gs'] : []);
}
const SKRIP_EMULATOR = new vm.Script(fs.readFileSync(path.join(__dirname, 'emulator.js'), 'utf8'), { filename: 'emulator.js' });
const SKRIP_GS = daftarGs().map((f) => new vm.Script(fs.readFileSync(path.join(AKAR, 'gas', f), 'utf8'), { filename: f }));
const SKRIP_PANGGIL = new vm.Script(
  'Object.defineProperty(this, "__hasil", { value: __keluaran(this[__namaFungsi].apply(this, JSON.parse(__args))), configurable: true, writable: true })',
  { filename: 'panggil.js' }
);
const HTML = {};
function bacaHtml(nama) {
  if (!(nama in HTML)) {
    const p = path.join(AKAR, 'html', nama.replace(/\.html$/i, '') + '.html');
    if (!/^[\w\- ]+$/.test(nama.replace(/\.html$/i, '')) || !fs.existsSync(p)) throw new Error('No HTML file named ' + nama + ' was found.');
    HTML[nama] = fs.readFileSync(p, 'utf8');
  }
  return HTML[nama];
}

// Fungsi yang dijalankan langsung di Node (butuh internet / database secara async).
const NATIVE = {};

// ---------------------------------------------------------------------
// Cache data di memori server
// ---------------------------------------------------------------------
const CACHE = {
  info: new Map(),   // nama -> {nama, urutan, meta, versi, versi_struktur}
  urutan: [],
  lembar: new Map(), // nama -> {rows, meta, versi, versiStruktur}
};

async function muatDaftar(q) {
  const r = await q.query('SELECT nama, urutan, meta, versi, versi_struktur FROM lembar ORDER BY urutan, nama');
  const info = new Map();
  r.rows.forEach((x) => info.set(x.nama, x));
  CACHE.info = info;
  CACHE.urutan = r.rows.map((x) => x.nama);
  for (const nama of Array.from(CACHE.lembar.keys())) if (!info.has(nama)) CACHE.lembar.delete(nama);
}

function lembarSegar(nama) {
  const i = CACHE.info.get(nama), e = CACHE.lembar.get(nama);
  return !!(i && e && e.versi === i.versi && e.versiStruktur === i.versi_struktur);
}

async function muatLembar(q, nama) {
  const i = CACHE.info.get(nama);
  if (!i) return;
  const e = CACHE.lembar.get(nama);
  if (e && e.versiStruktur === i.versi_struktur && e.versi < i.versi) {
    const r = await q.query('SELECT nomor, nilai FROM baris WHERE lembar = $1 AND seq > $2', [nama, e.versi]);
    const rows = e.rows.slice();
    r.rows.forEach((x) => { while (rows.length < x.nomor - 1) rows.push([]); rows[x.nomor - 1] = x.nilai; });
    CACHE.lembar.set(nama, { rows, meta: i.meta || {}, versi: i.versi, versiStruktur: i.versi_struktur });
    return;
  }
  const r = await q.query('SELECT nomor, nilai FROM baris WHERE lembar = $1 ORDER BY nomor', [nama]);
  const rows = [];
  r.rows.forEach((x) => { while (rows.length < x.nomor - 1) rows.push([]); rows[x.nomor - 1] = x.nilai; });
  CACHE.lembar.set(nama, { rows, meta: i.meta || {}, versi: i.versi, versiStruktur: i.versi_struktur });
}

async function muatProps(q) {
  const r = await q.query('SELECT kunci, nilai FROM properti');
  const o = {};
  r.rows.forEach((x) => { o[x.kunci] = x.nilai; });
  return o;
}

// ---------------------------------------------------------------------
// Bantuan byte untuk Utilities
// ---------------------------------------------------------------------
const keBuf = (arr) => Buffer.from(Array.from(arr, (x) => x & 255));
const keSigned = (buf) => Array.from(buf, (x) => (x > 127 ? x - 256 : x));

function buatHost(st) {
  return {
    tz: TZ,
    tzProses: process.env.TZ,
    baseUrl: st.baseUrl,
    env: { KUNCI_PORTAL: String(process.env.KUNCI_PORTAL || '').trim() }, // trim: spasi/baris baru ikut tertempel
    daftarLembar: () => CACHE.urutan.slice(),
    ambilLembar: (nama) => (lembarSegar(nama) ? CACHE.lembar.get(nama) : null),
    perlu: (jenis, nama) => { (jenis === 'lembar' ? st.perluLembar : jenis === 'sumber' ? st.perluSumber : st.perluCache).add(nama); },
    ambilSumber: (kode, nama) => sumber.ambil(kode, nama),
    infoSumber: (kode) => { const i = sumber.info(kode); return i === undefined ? undefined : JSON.parse(JSON.stringify(i)); },
    judulSumber: (kode) => (sumber.SUMBER[kode] ? sumber.SUMBER[kode].judul : kode),
    props: () => Object.assign({}, st.props),
    ambilCache: (k) => (st.cache.has(k) ? st.cache.get(k) : undefined),
    uuid: () => crypto.randomUUID(),
    digest: (alg, bytes) => keSigned(crypto.createHash(alg).update(keBuf(bytes)).digest()),
    hmac: (alg, bytes, kunci) => keSigned(crypto.createHmac(alg, keBuf(kunci)).update(keBuf(bytes)).digest()),
    b64: (bytes, aman) => { const s = keBuf(bytes).toString('base64'); return aman ? s.replace(/\+/g, '-').replace(/\//g, '_') : s; },
    b64d: (s) => keSigned(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    teksKeBytes: (s) => keSigned(Buffer.from(String(s), 'utf8')),
    bytesKeTeks: (bytes) => keBuf(bytes).toString('utf8'),
    html: (nama) => bacaHtml(nama),
    siapkanHtml: (isi) => sisipkanShim(isi, daftarFungsi()),
    log: (s) => { if (process.env.LOG_GAS !== '0') console.log('[gas]', s); },
  };
}

function buatKonteks(host) {
  const ctx = vm.createContext({ __H: host });
  SKRIP_EMULATOR.runInContext(ctx);
  SKRIP_GS.forEach((s) => s.runInContext(ctx));
  return ctx;
}

// Daftar fungsi yang boleh dipanggil dari halaman (seperti google.script.run:
// fungsi berakhiran "_" bersifat pribadi).
let FUNGSI = null;
function daftarFungsi() {
  if (!FUNGSI) {
    const st = { baseUrl: '', perluLembar: new Set(), perluCache: new Set(), perluSumber: new Set(), props: {}, cache: new Map() };
    const host = buatHost(st);
    const kosong = vm.createContext({ __H: host });
    SKRIP_EMULATOR.runInContext(kosong);
    const bawaan = new Set(Object.getOwnPropertyNames(kosong));
    const ctx = buatKonteks(host);
    FUNGSI = Object.getOwnPropertyNames(ctx).filter((n) => !bawaan.has(n) && typeof ctx[n] === 'function' && !/_$/.test(n) && !/^__/.test(n));
    Object.keys(NATIVE).forEach((n) => { if (FUNGSI.indexOf(n) < 0) FUNGSI.push(n); });
    FUNGSI.sort();
  }
  return FUNGSI;
}

function jalankanSekali(namaFungsi, argsJson, st) {
  st.perluLembar = new Set();
  st.perluCache = new Set();
  st.perluSumber = new Set();
  const host = buatHost(st);
  const ctx = buatKonteks(host);
  ctx.__namaFungsi = namaFungsi;
  ctx.__args = argsJson;
  let keluaran = null, galat = null;
  if (typeof ctx[namaFungsi] !== 'function') {
    galat = new Error('Script function not found: ' + namaFungsi);
  } else {
    try {
      SKRIP_PANGGIL.runInContext(ctx);
      keluaran = ctx.__hasil;
    } catch (e) {
      galat = e;
    }
  }
  const perubahan = JSON.parse(ctx.__ringkasPerubahan());
  return { keluaran, galat, perubahan, perlu: st.perluLembar.size + st.perluCache.size + st.perluSumber.size > 0 };
}

// ---------------------------------------------------------------------
// Menulis perubahan ke database (di dalam transaksi yang terkunci)
// ---------------------------------------------------------------------
async function tulisPerubahan(k, p) {
  const seq = (await k.query("SELECT nextval('seq_ubah') AS s")).rows[0].s;
  const disentuh = new Set();

  for (const nama of p.hapusLembar) await k.query('DELETE FROM lembar WHERE nama = $1', [nama]);

  for (const l of p.lembar) {
    if (!l.baru && l.asal && l.asal !== l.nama) {
      await k.query('UPDATE lembar SET nama = $2 WHERE nama = $1', [l.asal, l.nama]);
    }
  }
  const urutanBaru = p.urutan;
  for (const l of p.lembar) {
    const urutan = Math.max(0, urutanBaru.indexOf(l.nama));
    await k.query(
      `INSERT INTO lembar (nama, urutan, meta, versi, versi_struktur) VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (nama) DO UPDATE SET meta = EXCLUDED.meta, versi = EXCLUDED.versi,
         versi_struktur = CASE WHEN $5 THEN EXCLUDED.versi ELSE lembar.versi_struktur END`,
      [l.nama, urutan, JSON.stringify(l.meta || {}), seq, !!(l.struk || l.baru || (l.asal && l.asal !== l.nama))]
    );
    disentuh.add(l.nama);
    if (l.semua) {
      await k.query('DELETE FROM baris WHERE lembar = $1', [l.nama]);
      for (let i = 0; i < l.semua.length; i += 5000) {
        const potong = l.semua.slice(i, i + 5000);
        await k.query(
          `INSERT INTO baris (lembar, nomor, nilai, seq)
           SELECT $1, ($2::int + e.ord::int - 1), e.val, $3 FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY AS e(val, ord)`,
          [l.nama, i + 1, seq, JSON.stringify(potong)]
        );
      }
    } else if (l.baris && l.baris.length) {
      for (let i = 0; i < l.baris.length; i += 5000) {
        const potong = l.baris.slice(i, i + 5000);
        await k.query(
          `INSERT INTO baris (lembar, nomor, nilai, seq)
           SELECT $1, (e.val->>0)::int, e.val->1, $2 FROM jsonb_array_elements($3::jsonb) AS e(val)
           ON CONFLICT (lembar, nomor) DO UPDATE SET nilai = EXCLUDED.nilai, seq = EXCLUDED.seq`,
          [l.nama, seq, JSON.stringify(potong)]
        );
      }
    }
  }
  // urutan tab bila ada lembar baru / dihapus
  if (p.lembar.some((l) => l.baru) || p.hapusLembar.length) {
    await k.query(
      'UPDATE lembar SET urutan = x.ord - 1 FROM jsonb_array_elements_text($1::jsonb) WITH ORDINALITY AS x(nama, ord) WHERE lembar.nama = x.nama',
      [JSON.stringify(urutanBaru)]
    );
  }

  const setP = Object.keys(p.props);
  if (setP.length) {
    await k.query(
      `INSERT INTO properti (kunci, nilai) SELECT key, value FROM jsonb_each_text($1::jsonb)
       ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai`,
      [JSON.stringify(p.props)]
    );
  }
  if (p.propsHapus.length) await k.query('DELETE FROM properti WHERE kunci = ANY($1::text[])', [p.propsHapus]);

  const setC = Object.keys(p.cache);
  if (setC.length) {
    await k.query(
      `INSERT INTO cache_kv (kunci, nilai, kedaluwarsa)
       SELECT key, value->>'v', now() + ((value->>'s')::int * interval '1 second') FROM jsonb_each($1::jsonb)
       ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai, kedaluwarsa = EXCLUDED.kedaluwarsa`,
      [JSON.stringify(p.cache)]
    );
  }
  if (p.cacheHapus.length) await k.query('DELETE FROM cache_kv WHERE kunci = ANY($1::text[])', [p.cacheHapus]);
  if (Math.random() < 0.05) await k.query('DELETE FROM cache_kv WHERE kedaluwarsa < now()');

  for (const b of p.berkas) {
    if (b.ganti) await k.query('DELETE FROM berkas WHERE folder = $1 AND nama = $2', [b.folder, b.nama]);
    await k.query('INSERT INTO berkas (id, folder, nama, tipe, isi) VALUES ($1, $2, $3, $4, $5)', [b.id, b.folder, b.nama, b.tipe, Buffer.from(b.b64, 'base64')]);
  }
  return { seq, disentuh };
}

// Setelah COMMIT: perbarui cache memori langsung (tanpa membaca ulang database).
function terapkanKeCache(p, seq) {
  p.hapusLembar.forEach((n) => { CACHE.lembar.delete(n); CACHE.info.delete(n); });
  p.lembar.forEach((l) => {
    if (!l.baru && l.asal && l.asal !== l.nama) { CACHE.lembar.delete(l.asal); CACHE.info.delete(l.asal); }
    const lama = CACHE.lembar.get(l.nama);
    const infoLama = CACHE.info.get(l.nama);
    const strukBaru = !!(l.struk || l.baru || (l.asal && l.asal !== l.nama));
    let rows;
    if (l.semua) rows = l.semua;
    else if (lama && infoLama && lama.versi === infoLama.versi) {
      rows = lama.rows.slice();
      l.baris.forEach(([no, isi]) => { while (rows.length < no - 1) rows.push([]); rows[no - 1] = isi; });
    } else { CACHE.lembar.delete(l.nama); }
    const vs = strukBaru ? seq : (infoLama ? infoLama.versi_struktur : seq);
    CACHE.info.set(l.nama, { nama: l.nama, urutan: p.urutan.indexOf(l.nama), meta: l.meta, versi: seq, versi_struktur: vs });
    if (rows) CACHE.lembar.set(l.nama, { rows, meta: l.meta, versi: seq, versiStruktur: vs });
  });
  CACHE.urutan = p.urutan.slice();
}

// ---------------------------------------------------------------------
// Fungsi utama
// ---------------------------------------------------------------------
const CONDONG_TULIS = new Set();
async function jalankan(namaFungsi, args, opsi) {
  opsi = opsi || {};
  if (NATIVE[namaFungsi]) return { k: 'data', v: await NATIVE[namaFungsi].apply(null, (args || []).concat([{ db, baseUrl: opsi.baseUrl }])) };
  const pool = await db();
  const argsJson = JSON.stringify(args || []);
  const st = { baseUrl: opsi.baseUrl || '', props: {}, cache: new Map(), perluLembar: new Set(), perluCache: new Set(), perluSumber: new Set() };
  const [, props] = await Promise.all([muatDaftar(pool), muatProps(pool)]);
  st.props = props;

  let klien = null, terkunci = false, selesai = false;
  async function kunci() {
    klien = await pool.connect();
    await klien.query('BEGIN');
    await klien.query('SELECT pg_advisory_xact_lock(7171)');
    terkunci = true;
    await muatDaftar(klien);
    st.props = await muatProps(klien);
    st.cache = new Map();
  }
  try {
    // Fungsi yang terakhir kali menulis langsung dijalankan dalam kunci (hemat satu putaran).
    if (CONDONG_TULIS.has(namaFungsi)) await kunci();
    for (let coba = 0; coba < 40; coba++) {
      const q = terkunci ? klien : pool;
      const h = jalankanSekali(namaFungsi, argsJson, st);
      if (h.perlu) {
        const lembarPerlu = Array.from(st.perluLembar), cachePerlu = Array.from(st.perluCache);
        const perSumber = {};
        st.perluSumber.forEach((x) => { const [kode, nama] = x.split('\u0001'); (perSumber[kode] = perSumber[kode] || []).push(nama); });
        await Promise.all(lembarPerlu.map((n) => muatLembar(q, n)).concat(Object.keys(perSumber).map((kode) => sumber.siapkan(kode, perSumber[kode]))));
        if (cachePerlu.length) {
          const r = await q.query('SELECT kunci, nilai FROM cache_kv WHERE kunci = ANY($1::text[]) AND kedaluwarsa > now()', [cachePerlu]);
          cachePerlu.forEach((kk) => st.cache.set(kk, null));
          r.rows.forEach((x) => st.cache.set(x.kunci, x.nilai));
        }
        continue;
      }
      if (h.perubahan.ada && !terkunci) {
        CONDONG_TULIS.add(namaFungsi);
        await kunci();
        continue;
      }
      if (terkunci && !h.perubahan.ada) CONDONG_TULIS.delete(namaFungsi);
      if (terkunci) {
        let seq = null;
        if (h.perubahan.ada) seq = (await tulisPerubahan(klien, h.perubahan)).seq;
        await klien.query('COMMIT');
        selesai = true;
        if (seq !== null) terapkanKeCache(h.perubahan, seq);
      }
      if (h.galat) throw bersihkanGalat(h.galat);
      return JSON.parse(h.keluaran);
    }
    throw new Error('Server sibuk, coba lagi.');
  } catch (e) {
    if (klien && terkunci && !selesai) { try { await klien.query('ROLLBACK'); } catch (x) { /* abaikan */ } }
    throw e;
  } finally {
    if (klien) klien.release();
  }
}

function bersihkanGalat(e) {
  const pesan = e && e.message !== undefined ? String(e.message) : String(e);
  const g = new Error(pesan);
  g.dariGas = true;
  if (e && e.stack) g.stackGas = String(e.stack);
  return g;
}

module.exports = { jalankan, daftarFungsi, bacaHtml, _CACHE: CACHE };
