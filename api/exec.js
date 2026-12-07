'use strict';
// Pengganti alamat Web App (…/exec): menjalankan doGet / doPost dari Code.gs.
const { jalankan, daftarFungsi } = require('../lib/mesin');
const { halamanPenuh } = require('../lib/shim');
const { alamatDasar, bacaBody } = require('../lib/http');

function parameter(sp) {
  const p = {}, ps = {};
  sp.forEach((v, k) => { if (!(k in p)) p[k] = v; (ps[k] = ps[k] || []).push(v); });
  return { p, ps };
}

module.exports = async (req, res) => {
  const base = alamatDasar(req);
  const url = new URL(req.url, base);
  const { p, ps } = parameter(url.searchParams);
  const e = { parameter: p, parameters: ps, queryString: url.search.replace(/^\?/, ''), contextPath: '', contentLength: -1, pathInfo: '' };
  let fungsi = 'doGet';
  try {
    if (req.method === 'POST') {
      fungsi = 'doPost';
      const isi = await bacaBody(req, 6e6);
      const tipe = String(req.headers['content-type'] || 'text/plain').split(';')[0];
      e.postData = { contents: isi, length: Buffer.byteLength(isi), type: tipe, name: 'postData' };
      e.contentLength = e.postData.length;
      if (tipe === 'application/x-www-form-urlencoded') {
        new URLSearchParams(isi).forEach((v, k) => { if (!(k in e.parameter)) e.parameter[k] = v; (e.parameters[k] = e.parameters[k] || []).push(v); });
      }
    } else if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405; return res.end('Method not allowed');
    }
    const h = await jalankan(fungsi, [e], { baseUrl: base });
    res.setHeader('Cache-Control', 'no-store');
    if (h.k === 'html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(halamanPenuh(h.isi, h.judul, h.meta, daftarFungsi()));
    }
    if (h.k === 'teks') {
      res.setHeader('Content-Type', (h.tipe || 'text/plain') + '; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.end(h.isi);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!DOCTYPE html><meta charset="utf-8"><p>The script completed but did not return anything.</p>');
  } catch (err) {
    console.error('[exec]', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const pesan = String(err && err.message || err).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    res.end('<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Galat</title></head>' +
      '<body style="font-family:system-ui;padding:24px;color:#333"><h2>Aplikasi belum bisa dibuka</h2><p>' + pesan + '</p><p>Muat ulang halaman. Bila tetap gagal, periksa pengaturan di Vercel (lihat PANDUAN).</p></body></html>');
  }
};
