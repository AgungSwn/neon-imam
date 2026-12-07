'use strict';
/*
 * SUMBER DATA DASBOR (hanya MEMBACA)
 * ----------------------------------
 * Dasbor Imam membaca data dari 3 aplikasi lain. Tiap sumber diatur lewat
 * Environment Variable di Vercel:
 *
 *   JAMAAH_DATABASE_URL      alamat database Neon Aplikasi Jamaah
 *   MUSYAWARAH_DATABASE_URL  alamat database Neon Aplikasi Musyawarah
 *   KU_DATABASE_URL          alamat database Neon Aplikasi KU Desa
 *
 * Susunan database yang dikenali:
 *   1. "lembar"  : tabel lembar + baris (pola Aplikasi Jamaah/Musyawarah/Portal versi Vercel).
 *   2. "tabel"   : tabel biasa. Nama tabel & kolom dicocokkan dengan nama sheet & judul
 *                  kolom lama tanpa peduli huruf besar/kecil, spasi, atau garis bawah
 *                  (mis. sheet "BuktiSetor" = tabel bukti_setor, kolom "Tanggal Setor" = tanggal_setor).
 *
 * Cadangan bila sebuah aplikasi masih di Google Sheets:
 *   <SUMBER>_JEMBATAN_URL + JEMBATAN_KUNCI  -> alat/Jembatan_Sheets.gs (Web App Apps Script).
 *
 * Keamanan: setiap pembacaan database dijalankan di dalam transaksi READ ONLY,
 * jadi dasbor TIDAK BISA mengubah data aplikasi lain walaupun memakai akun pemilik.
 */
const { Pool, types } = require('pg');

types.setTypeParser(1700, (v) => (v === null ? null : Number(v))); // numeric -> angka (bukan teks)
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));   // bigint -> angka

const TTL_MS = Math.max(5, Number(process.env.SUMBER_SEGAR_DETIK) || 30) * 1000; // jeda cek perubahan

const SUMBER = {
  jamaah: {
    judul: 'Aplikasi Jamaah', env: 'JAMAAH_DATABASE_URL', jembatan: 'JAMAAH_JEMBATAN_URL',
    lembar: ['Presensi', 'JenisAcara', 'Acuan Kepengurusan', 'Susunan Pengurus', 'JadwalAcara', 'Jamaah', 'Petugas'],
  },
  musyawarah: {
    judul: 'Aplikasi Musyawarah', env: 'MUSYAWARAH_DATABASE_URL', jembatan: 'MUSYAWARAH_JEMBATAN_URL',
    lembar: ['Identitas', 'Peserta', 'Presensi', 'DataUsulan', 'Laporan'],
  },
  ku: {
    judul: 'KU Desa', env: 'KU_DATABASE_URL', jembatan: 'KU_JEMBATAN_URL',
    lembar: ['Pos', 'BuktiSetor', 'Transaksi', 'Target'],
  },
};

// Judul kolom yang dipakai Code.gs (untuk mode "tabel": kolom database -> judul lama)
const KOLOM = {
  ku: {
    Pos: ['Nama', 'Golongan'],
    BuktiSetor: ['Bulan', 'Kelompok', 'Status', 'Total', 'Tanggal Setor', 'Disetor Oleh', 'Diterima Oleh'],
    Transaksi: ['ID', 'Tanggal', 'Jenis', 'Pos', 'Kategori', 'Kelompok', 'Keterangan', 'Jumlah'],
    Target: ['Program', 'Kategori', 'Mulai (yyyy-mm)', 'Selesai (yyyy-mm)', 'Kelompok', 'Target'],
  },
  jamaah: {
    Presensi: ['Tanggal', 'Kehadiran', 'Nama Acara', 'Kelompok', 'ID Jamaah', 'Nama Peserta'],
    JenisAcara: ['Acara', 'Jenis'],
    'Acuan Kepengurusan': ['ID', 'Bagian', 'Dapukan', 'Induk', 'Urutan', 'Formasi', 'Jumlah'],
    'Susunan Pengurus': ['ID Dapukan', 'Formasi', 'Nama', 'ID Jamaah', 'Kelompok', 'Peran', 'Urutan'],
    JadwalAcara: ['Nama Acara', 'Tanggal', 'Tempat', 'Materi', 'Petugas'],
    Jamaah: ['Nama', 'Kelompok', 'Kategori'],
    Petugas: ['Bulan', 'Tahun', 'Nama Acara', 'Nama Job', 'Nama Personal'],
  },
  musyawarah: {
    Identitas: ['Nama Musyawarah', 'Tanggal', 'Jam', 'Tempat', 'Notulis', 'Pimpinan', 'Pengambil Keputusan'],
    Peserta: ['Nama Musyawarah'],
    Presensi: ['Tanggal Sesi', 'Nama Musyawarah', 'Kehadiran', 'Nama Peserta'],
    DataUsulan: ['Judul', 'Status', 'Aksi', 'Nama Musyawarah', 'Pengusul', 'Dapukan', 'Uraian', 'Keputusan', 'Deadline', 'PIC', 'Tanggal'],
    Laporan: ['Isi Laporan', 'Tanggal Sesi', 'Tanggal', 'Nama Musyawarah', 'Nama', 'Dapukan'],
  },
};

const norm = (s) => String(s || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');

// status per sumber
const ST = {};
Object.keys(SUMBER).forEach((k) => {
  ST[k] = { pool: null, url: '', mode: null, dicek: 0, info: new Map(), tabel: new Map(), lembar: new Map(), galat: null, janji: null };
});

function alamat(kode) { return String(process.env[SUMBER[kode].env] || '').trim(); }
function alamatJembatan(kode) { return String(process.env[SUMBER[kode].jembatan] || '').trim(); }
function diatur(kode) { return !!(alamat(kode) || alamatJembatan(kode)); }

function ambilPool(kode) {
  const s = ST[kode], url = alamat(kode);
  if (s.pool && s.url === url) return s.pool;
  if (s.pool) { s.pool.end().catch(() => {}); }
  const lokal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  s.url = url;
  s.pool = new Pool({
    connectionString: url.replace(/[?&]sslmode=[^&]*/, '').replace(/[?&]channel_binding=[^&]*/, ''),
    ssl: lokal ? false : { rejectUnauthorized: true },
    max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 20000,
  });
  s.pool.on('error', () => {});
  return s.pool;
}

// Jalankan fungsi di dalam transaksi BACA SAJA.
async function bacaSaja(kode, fn) {
  const k = await ambilPool(kode).connect();
  try {
    await k.query('BEGIN TRANSACTION READ ONLY');
    await k.query("SET LOCAL statement_timeout = '20s'");
    const h = await fn(k);
    await k.query('COMMIT');
    return h;
  } catch (e) {
    try { await k.query('ROLLBACK'); } catch (x) { /* abaikan */ }
    throw e;
  } finally { k.release(); }
}

function pesanGalat(kode, e) {
  const m = String(e && e.message || e);
  let saran = '';
  if (/password authentication|28P01/i.test(m)) saran = ' (username/password di ' + SUMBER[kode].env + ' salah)';
  else if (/permission denied/i.test(m)) saran = ' (akun database tidak punya izin baca)';
  else if (/ENOTFOUND|getaddrinfo|timeout|ECONN/i.test(m)) saran = ' (alamat database salah atau server tidak terjangkau)';
  return SUMBER[kode].judul + ': gagal membaca database' + saran + ' — ' + m.slice(0, 160);
}

// ------------------------------------------------------------ mode lembar / tabel
async function cekDaftar(kode) {
  const s = ST[kode];
  if (!alamat(kode)) return cekDaftarJembatan(kode);
  await bacaSaja(kode, async (k) => {
    if (!s.mode) {
      // Pola lembar/baris hanya dipakai bila memang berisi sheet milik sumber ini
      // (satu database bisa berisi tabel dua aplikasi sekaligus).
      const r = await k.query("SELECT to_regclass('lembar') IS NOT NULL AND to_regclass('baris') IS NOT NULL AS ada");
      let pakaiLembar = r.rows[0].ada;
      if (pakaiLembar) {
        const c = await k.query('SELECT count(*)::int AS n FROM lembar WHERE nama = ANY($1::text[])', [SUMBER[kode].lembar]);
        pakaiLembar = c.rows[0].n > 0;
      }
      s.mode = pakaiLembar ? 'lembar' : 'tabel';
    }
    if (s.mode === 'lembar') {
      const r = await k.query('SELECT nama, versi, versi_struktur FROM lembar');
      const info = new Map();
      r.rows.forEach((x) => info.set(x.nama, { versi: Number(x.versi), vs: Number(x.versi_struktur) }));
      s.info = info;
    } else {
      const r = await k.query(
        `SELECT table_schema AS skema, table_name AS nama FROM information_schema.tables
         WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_schema NOT LIKE 'pg\\_%'
         ORDER BY (table_schema = 'public') DESC, table_name`);
      const peta = new Map(), info = new Map();
      r.rows.forEach((x) => { const n = norm(x.nama); if (!peta.has(n)) peta.set(n, x); });
      s.tabel = peta;
      // sheet dianggap "ada" bila ada tabel yang namanya cocok (boleh berakhiran s / jamak sederhana)
      SUMBER[kode].lembar.forEach((nm) => {
        const t = peta.get(norm(nm)) || peta.get(norm(nm) + 's') || peta.get(norm(nm) + 'es');
        if (t) info.set(nm, { versi: Date.now(), vs: 0, tabel: t });
      });
      s.info = info;
    }
  });
}

function ubahNilai(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : { d: v.getTime() };
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'bigint') return Number(v);
  if (Buffer.isBuffer(v)) return '';
  return JSON.stringify(v);
}

async function muatSatu(kode, nama) {
  const s = ST[kode], i = s.info.get(nama);
  if (!i) return;
  if (s.mode === 'jembatan') return; // sudah dimuat bersama daftar
  if (s.mode === 'lembar') {
    const e = s.lembar.get(nama);
    if (e && e.versi === i.versi && e.vs === i.vs) return;
    await bacaSaja(kode, async (k) => {
      if (e && e.vs === i.vs && e.versi < i.versi) {
        const r = await k.query('SELECT nomor, nilai FROM baris WHERE lembar = $1 AND seq > $2', [nama, e.versi]);
        const rows = e.rows.slice();
        r.rows.forEach((x) => { while (rows.length < x.nomor - 1) rows.push([]); rows[x.nomor - 1] = x.nilai; });
        s.lembar.set(nama, { rows, meta: {}, versi: i.versi, vs: i.vs });
        return;
      }
      const r = await k.query('SELECT nomor, nilai FROM baris WHERE lembar = $1 ORDER BY nomor', [nama]);
      const rows = [];
      r.rows.forEach((x) => { while (rows.length < x.nomor - 1) rows.push([]); rows[x.nomor - 1] = x.nilai; });
      s.lembar.set(nama, { rows, meta: {}, versi: i.versi, vs: i.vs });
    });
    return;
  }
  // mode tabel
  const e = s.lembar.get(nama);
  if (e && e.versi === i.versi) return;
  await bacaSaja(kode, async (k) => {
    const t = i.tabel;
    const nmTabel = '"' + t.skema.replace(/"/g, '""') + '"."' + t.nama.replace(/"/g, '""') + '"';
    const ku = await k.query("SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2", [t.skema, t.nama]);
    const kol = ku.rows.map((x) => x.column_name);
    const urut = kol.indexOf('urut') >= 0 ? ' ORDER BY urut' : kol.indexOf('id') >= 0 ? ' ORDER BY id' : '';
    const r = await k.query('SELECT * FROM ' + nmTabel + urut + ' LIMIT 100000');
    const harap = (KOLOM[kode] && KOLOM[kode][nama]) || [];
    const kepala = r.fields.map((f) => { const n = norm(f.name); const c = harap.find((h) => norm(h) === n); return c || f.name; });
    const rows = [kepala];
    r.rows.forEach((x) => { rows.push(r.fields.map((f) => ubahNilai(x[f.name]))); });
    s.lembar.set(nama, { rows, meta: {}, versi: i.versi, vs: 0 });
  });
}

// ------------------------------------------------------------ mode jembatan (Apps Script)
async function cekDaftarJembatan(kode) {
  const s = ST[kode];
  s.mode = 'jembatan';
  const url = alamatJembatan(kode), kunci = String(process.env.JEMBATAN_KUNCI || '').trim();
  if (!kunci) throw new Error('JEMBATAN_KUNCI belum diisi di Vercel.');
  const u = url + (url.indexOf('?') < 0 ? '?' : '&') + 'sumber=' + kode + '&kunci=' + encodeURIComponent(kunci) + '&lembar=' + encodeURIComponent(SUMBER[kode].lembar.join(','));
  const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(25000) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error('Jembatan tidak menjawab JSON (cek alamat Web App & akses "Siapa saja").'); }
  if (!j.ok) throw new Error(j.e || 'Jembatan menolak.');
  const info = new Map(), versi = Date.now();
  Object.keys(j.lembar || {}).forEach((nm) => {
    const rows = (j.lembar[nm] || []).map((row) => row.map((c) => (c && typeof c === 'object' && c.d !== undefined ? { d: Date.parse(c.d) } : c)));
    info.set(nm, { versi, vs: 0 });
    s.lembar.set(nm, { rows, meta: {}, versi, vs: 0 });
  });
  s.info = info;
  s.namaJembatan = j.nama || '';
}

// ------------------------------------------------------------ API untuk mesin
async function segarkan(kode, paksa) {
  const s = ST[kode];
  if (!diatur(kode)) return;
  if (!paksa && s.dicek && Date.now() - s.dicek < TTL_MS && !s.galat) return;
  if (s.janji) return s.janji;
  s.janji = (async () => {
    try {
      if (alamat(kode) && s.mode === 'jembatan') s.mode = null;
      await cekDaftar(kode);
      s.galat = null;
      s.dicek = Date.now();
    } catch (e) {
      s.galat = s.mode === 'jembatan' ? SUMBER[kode].judul + ' (jembatan): ' + String(e.message || e).slice(0, 200) : pesanGalat(kode, e);
      s.dicek = Date.now();
      s.mode = s.mode === 'jembatan' ? null : s.mode;
    } finally { s.janji = null; }
  })();
  return s.janji;
}

/** Muat beberapa lembar dari satu sumber (dipanggil mesin saat kode .gs memintanya). */
async function siapkan(kode, namaLembar) {
  if (!SUMBER[kode]) return;
  await segarkan(kode);
  const s = ST[kode];
  if (s.galat || !diatur(kode)) return;
  // sekalian muat semua lembar yang biasa dipakai dasbor (hemat putaran)
  const semua = new Set(SUMBER[kode].lembar.concat(namaLembar || []).filter(Boolean));
  try {
    await Promise.all(Array.from(semua).map((n) => muatSatu(kode, n)));
  } catch (e) { s.galat = pesanGalat(kode, e); s.dicek = Date.now(); }
}

/** Dipanggil (sinkron) dari emulator. undefined = perlu dimuat dulu; null = sheet tidak ada. */
function ambil(kode, nama) {
  if (!SUMBER[kode]) throw new Error('Sumber data tidak dikenal: ' + kode);
  if (!diatur(kode)) throw new Error(SUMBER[kode].judul + ': alamat database belum diisi. Isi ' + SUMBER[kode].env + ' di Vercel (lihat PANDUAN).');
  const s = ST[kode];
  if (s.galat && Date.now() - s.dicek >= 10000) return undefined; // coba lagi (gangguan sesaat)
  if (s.galat) throw new Error(s.galat);
  if (!s.dicek || Date.now() - s.dicek >= TTL_MS) return undefined;
  if (!nama) return null;
  const i = s.info.get(nama);
  if (!i) return null;
  const e = s.lembar.get(nama);
  if (!e || e.versi !== i.versi || (s.mode === 'lembar' && e.vs !== i.vs)) return undefined;
  return e;
}

/** Ringkasan untuk menu Pengaturan. undefined = perlu dimuat dulu. */
function info(kode) {
  const d = SUMBER[kode];
  if (!d) return null;
  if (!diatur(kode)) return { judul: d.judul, diatur: false, env: d.env };
  const s = ST[kode];
  if (!s.dicek || Date.now() - s.dicek >= (s.galat ? 10000 : TTL_MS)) return undefined;
  const ada = d.lembar.filter((n) => s.info.has(n));
  const kurang = d.lembar.filter((n) => !s.info.has(n));
  const out = { judul: d.judul, diatur: true, env: d.env, mode: s.mode, galat: s.galat, ada, kurang };
  if (s.mode === 'tabel') out.tabel = Array.from(s.tabel.values()).slice(0, 40).map((t) => (t.skema === 'public' ? '' : t.skema + '.') + t.nama);
  if (s.mode === 'lembar') out.jumlahLembar = s.info.size;
  return out;
}

module.exports = { SUMBER, siapkan, segarkan, ambil, info, _ST: ST };
