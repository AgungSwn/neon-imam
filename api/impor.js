'use strict';
/*
 * Menerima data dari Google Sheets (dikirim oleh alat/Ekspor_ke_Neon.gs).
 * Dilindungi IMPOR_KUNCI. Setelah impor selesai, HAPUS IMPOR_KUNCI di Vercel
 * agar fitur ini mati.
 */
const crypto = require('crypto');
const { db } = require('../lib/db');
const { bacaBody, kirimJson } = require('../lib/http');

// Ringkas sel tanggal: ISO -> angka milidetik, dan buang teks tampilan bila sama dengan tampilan bawaan.
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: process.env.ZONA_WAKTU || 'Asia/Jakarta', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function tampilBawaan(ms) {
  const o = {}; fmt.formatToParts(new Date(ms)).forEach((p) => { o[p.type] = p.value; });
  const tgl = o.day + '/' + o.month + '/' + o.year, jam = o.hour + ':' + o.minute + ':' + o.second;
  return jam === '00:00:00' ? tgl : tgl + ' ' + jam;
}
function ringkasBaris(baris) {
  return baris.map((row) => (Array.isArray(row) ? row.map((c) => {
    if (c && typeof c === 'object' && c.d !== undefined) {
      const ms = typeof c.d === 'number' ? c.d : Date.parse(c.d);
      if (isNaN(ms)) return c.f !== undefined ? String(c.f) : '';
      return (c.f === undefined || c.f === tampilBawaan(ms)) ? { d: ms } : { d: ms, f: c.f };
    }
    return c;
  }) : []));
}

function kunciCocok(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = async (req, res) => {
  const kunci = String(process.env.IMPOR_KUNCI || '').trim();
  if (kunci.length < 16) return kirimJson(res, 403, { ok: false, e: 'Fitur impor mati. Isi IMPOR_KUNCI (min. 16 karakter) di Vercel untuk menyalakan.' });
  if (req.method !== 'POST') return kirimJson(res, 405, { ok: false, e: 'Gunakan POST.' });
  if (!kunciCocok(req.headers['x-kunci-impor'], kunci)) return kirimJson(res, 401, { ok: false, e: 'Kunci impor salah.' });
  let d;
  try { d = JSON.parse(await bacaBody(req, 8e6)); } catch (e) { return kirimJson(res, 400, { ok: false, e: 'JSON tidak valid.' }); }
  const pool = await db();
  const k = await pool.connect();
  try {
    await k.query('BEGIN');
    await k.query('SELECT pg_advisory_xact_lock(7171)');
    let hasil = {};
    if (d.aksi === 'mulai') {
      if (!d.kosongkan) throw new Error('Kirim kosongkan:true untuk mengosongkan data lama.');
      await k.query('DELETE FROM baris; DELETE FROM lembar; DELETE FROM properti; DELETE FROM cache_kv;');
    } else if (d.aksi === 'lembar') {
      const nama = String(d.nama || '');
      if (!nama) throw new Error('Nama lembar kosong.');
      const seq = (await k.query("SELECT nextval('seq_ubah') AS s")).rows[0].s;
      await k.query(
        `INSERT INTO lembar (nama, urutan, meta, versi, versi_struktur) VALUES ($1, $2, $3, $4, $4)
         ON CONFLICT (nama) DO UPDATE SET urutan = EXCLUDED.urutan, meta = EXCLUDED.meta, versi = EXCLUDED.versi, versi_struktur = EXCLUDED.versi_struktur`,
        [nama, Number(d.urutan) || 0, JSON.stringify(d.meta || {}), seq]
      );
      const baris = ringkasBaris(Array.isArray(d.baris) ? d.baris : []);
      if (baris.length) {
        await k.query(
          `INSERT INTO baris (lembar, nomor, nilai, seq)
           SELECT $1, ($2::int + e.ord::int - 1), e.val, $3 FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY AS e(val, ord)
           ON CONFLICT (lembar, nomor) DO UPDATE SET nilai = EXCLUDED.nilai, seq = EXCLUDED.seq`,
          [nama, Number(d.mulai) || 1, seq, JSON.stringify(baris)]
        );
      }
      hasil = { diterima: baris.length };
    } else if (d.aksi === 'properti') {
      await k.query(
        `INSERT INTO properti (kunci, nilai) SELECT key, value FROM jsonb_each_text($1::jsonb)
         ON CONFLICT (kunci) DO UPDATE SET nilai = EXCLUDED.nilai`,
        [JSON.stringify(d.data || {})]
      );
      hasil = { diterima: Object.keys(d.data || {}).length };
    } else if (d.aksi === 'selesai') {
      const seq = (await k.query("SELECT nextval('seq_ubah') AS s")).rows[0].s;
      await k.query('UPDATE lembar SET versi = $1, versi_struktur = $1', [seq]);
      const r = await k.query('SELECT l.nama, l.urutan, count(b.nomor)::int AS baris FROM lembar l LEFT JOIN baris b ON b.lembar = l.nama GROUP BY l.nama, l.urutan ORDER BY l.urutan');
      hasil = { lembar: r.rows };
    } else {
      throw new Error('Aksi tidak dikenal.');
    }
    await k.query('COMMIT');
    kirimJson(res, 200, Object.assign({ ok: true }, hasil));
  } catch (e) {
    try { await k.query('ROLLBACK'); } catch (x) { /* abaikan */ }
    kirimJson(res, 500, { ok: false, e: e.message });
  } finally {
    k.release();
  }
};
