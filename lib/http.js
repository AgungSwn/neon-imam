'use strict';
function alamatDasar(req) {
  if (process.env.ALAMAT_APLIKASI) return process.env.ALAMAT_APLIKASI.replace(/\/+$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = String(req.headers['x-forwarded-proto'] || (/^(localhost|127\.)/.test(host) ? 'http' : 'https')).split(',')[0];
  return proto + '://' + host;
}
function bacaBody(req, batas) {
  if (req.body !== undefined && req.body !== null && typeof req.body !== 'object') return Promise.resolve(String(req.body));
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return Promise.resolve(JSON.stringify(req.body));
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
  return new Promise((ok, gagal) => {
    const bag = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > (batas || 6e6)) { gagal(new Error('Data terlalu besar.')); req.destroy(); } else bag.push(c); });
    req.on('end', () => ok(Buffer.concat(bag).toString('utf8')));
    req.on('error', gagal);
  });
}
function kirimJson(res, kode, obj) {
  res.statusCode = kode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
module.exports = { alamatDasar, bacaBody, kirimJson };
