// Uji cepat Dasbor Imam di komputer sendiri (server lokal harus jalan: npm run dev).
//   ALAMAT=http://localhost:3000 KUNCI_PORTAL=... IMPOR_KUNCI=... node alat/uji.js
// PERINGATAN: uji ini MENGOSONGKAN database dasbor (DATABASE_URL) lalu mengisi akun contoh.
// Database Jamaah/Musyawarah/KU hanya DIBACA. Jangan arahkan DATABASE_URL ke database asli.
const crypto = require('crypto');
const ALAMAT = (process.env.ALAMAT || 'http://localhost:3000').replace(/\/+$/, '');
const KUNCI = process.env.KUNCI_PORTAL || '';
const IMPOR = process.env.IMPOR_KUNCI || '';
let gagal = 0;
const cek = (nama, benar, info) => { console.log((benar ? 'OK   ' : 'GAGAL') + ' ' + nama + (benar ? '' : '  ' + JSON.stringify(info).slice(0, 400))); if (!benar) gagal++; };
const hash = (pw, salt) => crypto.createHash('sha256').update(salt + '|' + pw).digest('hex');
const b64 = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function tiket(o) {
  const badan = b64(JSON.stringify(Object.assign({ a: 'imam', exp: Date.now() + 60000, k: crypto.randomUUID() }, o)));
  return badan + '.' + crypto.createHmac('sha256', KUNCI).update(badan).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function impor(obj) {
  const r = await fetch(ALAMAT + '/api/impor', { method: 'POST', headers: { 'content-type': 'application/json', 'x-kunci-impor': IMPOR }, body: JSON.stringify(obj) });
  return r.json();
}
async function rpc(f, ...a) {
  const r = await fetch(ALAMAT + '/api/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ f, a }) });
  return r.json();
}

(async () => {
  const salt = 'salt-uji-1';
  const akun = [{ u: 'admin', nama: 'Administrator', peran: 'admin', salt, hash: hash('rahasia123', salt), aktif: true },
    { u: 'imam', nama: 'Imam Desa', peran: 'lihat', salt, hash: hash('imam4567', salt), aktif: true }];
  cek('impor mulai', (await impor({ aksi: 'mulai', kosongkan: true })).ok);
  cek('impor akun & kota', (await impor({ aksi: 'properti', data: { AKUN: JSON.stringify(akun), KOTA: 'Malang' } })).ok);
  cek('impor selesai', (await impor({ aksi: 'selesai' })).ok);

  const hal = await (await fetch(ALAMAT + '/')).text();
  cek('halaman utama tampil', /Dasbor Imam/.test(hal) && /google\.script/.test(hal), hal.slice(0, 200));

  cek('password lama imam123 tidak berlaku lagi', !(await rpc('login', 'admin', 'imam123')).ok);
  const m = await rpc('login', 'admin', 'rahasia123');
  cek('login admin (password lama dari Apps Script)', m.ok && m.v.user.peran === 'admin', m);
  const tok = m.v.token;
  const lap = await rpc('getLaporan', tok, '2026-12');
  cek('laporan terbentuk', lap.ok && lap.v.label === 'Desember 2026', lap);
  if (lap.ok) ['keuangan', 'kegiatan', 'musyawarah', 'kepengurusan'].forEach((k) => console.log('      ' + k + ': ' + (lap.v[k].error || 'ada data')));
  const pg = await rpc('getPengaturan', tok);
  cek('status sumber data', pg.ok && /Jamaah:/.test(pg.v.status), pg);
  if (pg.ok) console.log('      ' + pg.v.status);
  cek('simpan kota', (await rpc('simpanPengaturan', tok, { KOTA: 'Kota Malang' })).ok);

  const mi = await rpc('login', 'imam', 'imam4567');
  cek('login pembaca', mi.ok && mi.v.user.peran === 'lihat' && mi.v.kota === 'Kota Malang', mi);
  cek('pembaca tidak boleh buka pengaturan', !(await rpc('getPengaturan', mi.v.token)).ok);
  cek('tambah akun', (await rpc('simpanAkun', tok, { u: 'wakil', nama: 'Wakil', peran: 'lihat', password: 'wakil1234', baru: true })).ok);
  cek('ganti password', (await rpc('gantiPasswordSaya', mi.v.token, 'imam4567', 'imambaru99')).ok);
  cek('hapus akun', (await rpc('hapusAkun', tok, 'wakil')).ok);
  cek('daftar akun', (await rpc('listAkun', tok)).v.length === 2);

  if (KUNCI) {
    const s = await rpc('masukSSOImam', tiket({ u: 'agung', n: 'Agung', r: 'admin' }));
    cek('masuk lewat Portal (admin)', s.ok && (await rpc('getPengaturan', s.v.token)).ok, s);
    const tk = tiket({ u: 'tamu', n: 'Tamu', r: 'lihat' });
    const s2 = await rpc('masukSSOImam', tk);
    cek('masuk lewat Portal (pembaca)', s2.ok && !(await rpc('getPengaturan', s2.v.token)).ok, s2);
    cek('tiket tidak bisa dipakai 2x', !(await rpc('masukSSOImam', tk)).ok);
    cek('tiket untuk aplikasi lain ditolak', !(await rpc('masukSSOImam', tiket({ u: 'x', r: 'admin', a: 'jamaah' }))).ok);
  }
  cek('fungsi pribadi tidak bisa dipanggil', !(await rpc('lapKeuangan_', '2026-12')).ok);
  cek('keluar', (await rpc('logout', tok)).ok && !(await rpc('getSaya', tok)).ok);

  console.log(gagal ? '\n' + gagal + ' uji GAGAL' : '\nSemua uji lolos');
  process.exit(gagal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
