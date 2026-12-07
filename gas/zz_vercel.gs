/**
 * =====================================================================
 *  PENYESUAIAN VERSI VERCEL + NEON — DASBOR IMAM (dimuat PALING AKHIR)
 *  Code.gs asli tetap dipakai apa adanya. Yang diganti di sini:
 *
 *  1. Sumber data: dulu openById(ID spreadsheet). Sekarang dasbor membaca
 *     database Neon tiap aplikasi (BACA SAJA). Alamatnya diisi di Vercel:
 *     JAMAAH_DATABASE_URL, MUSYAWARAH_DATABASE_URL, KU_DATABASE_URL.
 *  2. Menu Pengaturan: menampilkan status ketiga database; yang bisa
 *     diubah dari dasbor hanya "Kota".
 *  3. Masuk lewat Portal (?sso=TIKET, aplikasi "imam"): peran admin / lihat
 *     mengikuti isian kolom "Imam" di akun Portal.
 *  4. doGet memakai createHtmlOutputFromFile (halaman tidak memakai <? ?>).
 * =====================================================================
 */
var SUMBER_PROP_ = { JAMAAH_SS_ID: 'jamaah', MUSY_SS_ID: 'musyawarah', KU_SS_ID: 'ku' };
var SUMBER_URUT_ = [['jamaah', 'Jamaah'], ['ku', 'KU Desa'], ['musyawarah', 'Musyawarah']];

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.sso) return halamanSSOImam_(p.sso);
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle(APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Tidak perlu dijalankan di Vercel; akun admin dibuat otomatis bila belum ada. */
function setupDasbor() { akun_(); return 'Dasbor siap.'; }

/* ---------------------------------------------------------- SUMBER DATA */
function buka_(prop) {
  var kode = SUMBER_PROP_[prop];
  if (!kode) throw new Error('Sumber data tidak dikenal: ' + prop);
  return SpreadsheetApp.openById('sumber:' + kode);
}

function cekSumber_() {
  return SUMBER_URUT_.map(function (x) {
    var i = __infoSumber(x[0]);
    if (!i.diatur) return x[1] + ': belum diatur (isi ' + i.env + ' di Vercel)';
    if (i.galat) return x[1] + ': GAGAL — ' + String(i.galat).replace(i.judul + ': ', '');
    var t = x[1] + ': OK';
    if (i.mode === 'tabel') t += ' (tabel biasa)';
    if (i.mode === 'jembatan') t += ' (lewat Google Sheets)';
    if (i.kurang && i.kurang.length) {
      t += ', tidak ditemukan: ' + i.kurang.join(', ');
      if (i.mode === 'tabel' && i.tabel) t += ' [tabel yang ada: ' + (i.tabel.join(', ') || '-') + ']';
    }
    return t;
  }).join(' · ');
}

function getPengaturan(token) {
  sesi_(token, true);
  var p = PropertiesService.getScriptProperties();
  return {
    KU_SS_ID: 'Diatur di Vercel: KU_DATABASE_URL',
    JAMAAH_SS_ID: 'Diatur di Vercel: JAMAAH_DATABASE_URL',
    MUSY_SS_ID: 'Diatur di Vercel: MUSYAWARAH_DATABASE_URL',
    KOTA: p.getProperty('KOTA') || 'Malang',
    status: cekSumber_()
  };
}

function simpanPengaturan(token, d) {
  sesi_(token, true);
  d = d || {};
  var kota = String(d.KOTA || '').trim().slice(0, 40);
  if (kota) PropertiesService.getScriptProperties().setProperty('KOTA', kota);
  return 'Pengaturan disimpan. ' + cekSumber_();
}

/* ---------------------------------------------------------- SESI */
// Isi sesi di cache: username akun dasbor, atau "sso|{...}" untuk yang masuk lewat Portal.
function sesi_(token, adminSaja) {
  var c = CacheService.getScriptCache();
  var v = token && c.get('D_' + token);
  if (!v) throw new Error('SESI_HABIS');
  var a;
  if (v.indexOf('sso|') === 0) {
    var d = {};
    try { d = JSON.parse(v.slice(4)); } catch (e) { c.remove('D_' + token); throw new Error('SESI_HABIS'); }
    a = { u: d.u, nama: d.n || d.u, peran: d.p === 'admin' ? 'admin' : 'lihat', aktif: true, sso: true };
  } else {
    a = akun_().filter(function (x) { return x.u === (v === '1' ? 'admin' : v); })[0];
    if (!a || a.aktif === false) { c.remove('D_' + token); throw new Error('SESI_HABIS'); }
  }
  c.put('D_' + token, v, SESI_DETIK);
  if (adminSaja && a.peran !== 'admin') throw new Error('Hanya admin yang bisa melakukan ini.');
  return a;
}

function gantiPasswordSaya(token, lama, baru) {
  var a = sesi_(token);
  if (a.sso) throw new Error('Anda masuk lewat Portal. Ganti password di Portal Desa.');
  if (hash_(String(lama || ''), a.salt) !== a.hash) throw new Error('Password lama salah.');
  if (String(baru || '').length < 6) throw new Error('Password baru minimal 6 karakter.');
  var l = akun_(); var x = l.filter(function (y) { return y.u === a.u; })[0];
  x.salt = Utilities.getUuid(); x.hash = hash_(String(baru), x.salt); simpanAkun_(l);
  return 'Password berhasil diganti.';
}

/* ---------------------------------------------------------- MASUK LEWAT PORTAL */
/** Dipanggil halaman ?sso=. Tiket dari Portal: a = "imam", r = "admin" | "lihat". */
function masukSSOImam(tiket) {
  var d = _ssoPeriksa_(tiket, 'imam');
  var u = String(d.u || '').trim().toLowerCase();
  if (!u) throw new Error('Tiket tidak berisi username.');
  var peran = d.r === 'admin' ? 'admin' : 'lihat';
  var t = Utilities.getUuid();
  CacheService.getScriptCache().put('D_' + t, 'sso|' + JSON.stringify({ u: u, n: String(d.n || u).slice(0, 60), p: peran }), SESI_DETIK);
  return { token: t };
}

function halamanSSOImam_(tiket) {
  var html = '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8">' +
    '<style>html,body{margin:0;height:100%;background:#f3f4f6;font-family:system-ui,-apple-system,Segoe UI,sans-serif}' +
    '.m{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#1f2937}' +
    '.b{width:34px;height:34px;border:4px solid #fde68a;border-top-color:#d97706;border-radius:50%;animation:p .8s linear infinite}' +
    '@keyframes p{to{transform:rotate(360deg)}}.t{font-weight:700}.e{color:#9b1c1c;max-width:320px;text-align:center}' +
    '.a{display:inline-block;padding:12px 20px;background:#d97706;color:#fff;border-radius:12px;text-decoration:none;font-weight:700}</style></head>' +
    '<body><div class="m"><div class="b"></div><div class="t">Masuk lewat Portal...</div></div><script>(function(){' +
    'var tiket=' + JSON.stringify(String(tiket || '')) + ';' +
    'try{history.replaceState(null,"",location.pathname);}catch(e){}' +
    'function buka(){location.replace(location.pathname);}' +
    'function gagal(e){document.querySelector(".m").innerHTML="<div class=\\"t\\">Gagal masuk lewat Portal</div><div class=\\"e\\"></div>' +
      '<a class=\\"a\\" href=\\""+location.pathname+"\\">Buka Dasbor Imam</a>";document.querySelector(".e").textContent=String(e&&e.message||e);}' +
    'google.script.run.withSuccessHandler(function(r){try{sessionStorage.setItem("imam_t",r.token);}catch(e){}buka();})' +
      // dimuat ulang (tiket sudah terpakai / kedaluwarsa): buka dasbor seperti biasa (sesi lama di tab ini tetap berlaku)
      '.withFailureHandler(function(e){if(/sudah dipakai|kedaluwarsa/i.test(String(e&&e.message||e)))buka();else gagal(e);})' +
      '.masukSSOImam(tiket);' +
    '})();</script></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
