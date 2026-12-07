// Server untuk mencoba di komputer sendiri:  DATABASE_URL=... node alat/server-lokal.js
const http = require('http');
const path = require('path');
const rute = {
  '/api/exec': require(path.join(__dirname, '..', 'api', 'exec')),
  '/api/rpc': require(path.join(__dirname, '..', 'api', 'rpc')),
  '/api/impor': require(path.join(__dirname, '..', 'api', 'impor')),
};
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = u.pathname;
  if (p === '/' || p === '/exec' || p === '/dev') p = '/api/exec';
  const publik = path.join(__dirname, '..', 'public', path.normalize(p).replace(/^([\\/]*\.\.)+/, ''));
  if (!rute[p] && p !== '/' && require('fs').existsSync(publik) && require('fs').statSync(publik).isFile()) {
    const jenis = { '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8' };
    res.setHeader('Content-Type', jenis[path.extname(publik)] || 'application/octet-stream');
    return res.end(require('fs').readFileSync(publik));
  }
  const h = rute[p];
  if (!h) { res.statusCode = 404; return res.end('404'); }
  Promise.resolve(h(req, res)).catch((e) => { console.error(e); res.statusCode = 500; res.end(String(e)); });
}).listen(process.env.PORT || 3000, () => console.log('Buka http://localhost:' + (process.env.PORT || 3000)));
