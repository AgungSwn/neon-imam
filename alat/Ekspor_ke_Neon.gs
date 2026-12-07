/**
 * =====================================================================
 *  EKSPOR AKUN DASBOR KE NEON (sekali jalan)
 *  Tempel berkas ini sebagai file baru di proyek Apps Script LAMA
 *  "Dasbor Imam", isi 2 baris di bawah, lalu jalankan fungsi  eksporKeNeon
 *  dari editor.
 *
 *  Yang dikirim (dari Script Properties): daftar akun dasbor (AKUN:
 *  username, nama, peran, password terenkripsi) dan KOTA.
 *  Password semua akun tetap sama. Yang sedang login perlu login ulang sekali.
 *  Data dasbor di Neon DIKOSONGKAN dulu, lalu diisi ulang. Aman dijalankan
 *  berulang kali. Data Jamaah / Musyawarah / KU TIDAK ikut dikirim (dasbor
 *  membacanya langsung dari database masing-masing aplikasi).
 * =====================================================================
 */
var NEON_ALAMAT = 'https://GANTI-DENGAN-ALAMAT-DASBOR.vercel.app';
var NEON_KUNCI  = 'GANTI-DENGAN-IMPOR_KUNCI-YANG-SAMA-DI-VERCEL';

var EKSPOR_PROPERTI_ = ['AKUN', 'KOTA', 'PASSWORD_SALT', 'PASSWORD_HASH'];

function eksporKeNeon() {
  if (/GANTI/.test(NEON_ALAMAT) || /GANTI/.test(NEON_KUNCI)) throw new Error('Isi dulu NEON_ALAMAT dan NEON_KUNCI di bagian atas berkas ini.');
  var p = PropertiesService.getScriptProperties().getProperties(), data = {};
  EKSPOR_PROPERTI_.forEach(function (k) { if (p[k] !== undefined && p[k] !== null && p[k] !== '') data[k] = String(p[k]); });
  var akun = [];
  try { akun = JSON.parse(data.AKUN || '[]'); } catch (e) {}
  _eksporKirim_({ aksi: 'mulai', kosongkan: true });
  _eksporKirim_({ aksi: 'properti', data: data });
  _eksporKirim_({ aksi: 'selesai' });
  Logger.log('SELESAI. Terkirim: ' + akun.length + ' akun (' + akun.map(function (a) { return a.u; }).join(', ') + '), kota: ' + (data.KOTA || '-'));
  if (!akun.length) Logger.log('Catatan: belum ada daftar akun. Di dasbor baru, login awal admin / imam123 lalu segera ganti password.');
}

function _eksporKirim_(obj) {
  var url = NEON_ALAMAT.replace(/\/+$/, '') + '/api/impor';
  for (var coba = 1; coba <= 3; coba++) {
    var r = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(obj),
      headers: { 'x-kunci-impor': NEON_KUNCI }, muteHttpExceptions: true
    });
    var kode = r.getResponseCode(), teks = r.getContentText();
    var j = null; try { j = JSON.parse(teks); } catch (e) {}
    if (kode === 200 && j && j.ok) return j;
    if (coba === 3 || kode === 401 || kode === 403) throw new Error('Gagal kirim (' + kode + '): ' + (j && j.e || teks.slice(0, 300)));
    Utilities.sleep(2000 * coba);
  }
}
