'use strict';
// Pengganti google.script.run: POST /api/rpc  {f: "namaFungsi", a: [argumen...]}
const { jalankan, daftarFungsi } = require('../lib/mesin');
const { alamatDasar, bacaBody, kirimJson } = require('../lib/http');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return kirimJson(res, 405, { ok: false, e: 'Gunakan POST.' });
  let isi;
  try { isi = JSON.parse(await bacaBody(req, 6e6) || '{}'); } catch (e) { return kirimJson(res, 400, { ok: false, e: 'Permintaan tidak valid.' }); }
  const f = String(isi.f || '');
  if (!/^[A-Za-z$][\w$]*$/.test(f) || daftarFungsi().indexOf(f) < 0) return kirimJson(res, 404, { ok: false, e: 'Script function not found: ' + f });
  const a = Array.isArray(isi.a) ? isi.a : [];
  try {
    const hasil = await jalankan(f, a, { baseUrl: alamatDasar(req) });
    kirimJson(res, 200, { ok: true, v: hasil.k === 'data' ? hasil.v : (hasil.isi !== undefined ? hasil.isi : null) });
  } catch (e) {
    if (!e.dariGas) console.error('[rpc]', f, e);
    else if (process.env.LOG_GAS !== '0') console.warn('[rpc]', f, e.message);
    kirimJson(res, 200, { ok: false, e: e.message || String(e) });
  }
};
