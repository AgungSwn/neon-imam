/**
 * =====================================================================
 *  JEMBATAN GOOGLE SHEETS (CADANGAN — hanya bila perlu)
 *  Dipakai HANYA bila salah satu aplikasi (mis. KU Desa) datanya masih di
 *  Google Sheets, atau database Neon-nya belum bisa dibaca dasbor.
 *  Dasbor di Vercel akan membaca sheet lewat Web App ini (BACA SAJA).
 *
 *  Langkah:
 *   1. script.google.com > Proyek baru > beri nama "Jembatan Dasbor".
 *   2. Tempel berkas ini (ganti seluruh isi Code.gs). Isi KUNCI dan ID di bawah.
 *   3. Terapkan > Deployment baru > Jenis: Aplikasi web
 *        Jalankan sebagai: Saya   ·   Yang memiliki akses: Siapa saja
 *      Izinkan akses, lalu salin URL Web App (.../exec).
 *   4. Di Vercel (proyek dasbor) isi:
 *        KU_JEMBATAN_URL = URL Web App tadi
 *        JEMBATAN_KUNCI  = KUNCI yang sama dengan di bawah
 *      (dan JANGAN isi KU_DATABASE_URL, karena database lebih diutamakan).
 * =====================================================================
 */
var KUNCI = 'GANTI-DENGAN-KATA-ACAK-MIN-20-KARAKTER';
var ID = {
  ku: '1f4JMU5ThXkAkKYhzCZ4HT5ZnJL_51ZqEsvyogXox124',          // spreadsheet "KU DESA CB"
  jamaah: '1XxF464yafl6Oi5K4c23K8Y5WZpTiryl4Xjp8IFw_BqI',
  musyawarah: '1AbxNLwmcPnyo5YWSFPLlB0VzslP79EPoKeYM5WSay7Y'
};
// Sheet yang boleh dibaca (selain ini ditolak)
var BOLEH = {
  ku: ['Pos', 'BuktiSetor', 'Transaksi', 'Target'],
  jamaah: ['Presensi', 'JenisAcara', 'Acuan Kepengurusan', 'Susunan Pengurus', 'JadwalAcara', 'Jamaah', 'Petugas'],
  musyawarah: ['Identitas', 'Peserta', 'Presensi', 'DataUsulan', 'Laporan']
};

function doGet(e) {
  var p = (e && e.parameter) || {}, out;
  try {
    if (/GANTI/.test(KUNCI) || KUNCI.length < 20) throw new Error('KUNCI jembatan belum diisi (min. 20 karakter).');
    if (String(p.kunci || '') !== KUNCI) { Utilities.sleep(500); throw new Error('Kunci jembatan salah.'); }
    var kode = String(p.sumber || '');
    if (!ID[kode]) throw new Error('Sumber tidak dikenal: ' + kode);
    var ss = SpreadsheetApp.openById(ID[kode]), lembar = {};
    String(p.lembar || '').split(',').forEach(function (n) {
      n = n.trim();
      if (!n || BOLEH[kode].indexOf(n) < 0) return;
      var sh = ss.getSheetByName(n);
      if (!sh || sh.getLastRow() < 1) return;
      lembar[n] = sh.getDataRange().getValues().map(function (r) {
        return r.map(function (c) { return c instanceof Date ? { d: c.toISOString() } : c; });
      });
    });
    out = { ok: true, nama: ss.getName(), lembar: lembar };
  } catch (err) {
    out = { ok: false, e: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
