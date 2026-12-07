/**
 * =====================================================================
 *  DASBOR IMAM DESA CANDI BADUT  — laporan ringkas untuk pimpinan
 *  Google Apps Script (project berdiri sendiri, tidak perlu spreadsheet sendiri)
 *
 *  Hanya MEMBACA data dari 3 aplikasi:
 *   1. Aplikasi Jamaah     → kegiatan (presensi, jadwal), kepengurusan, petugas, jamaah
 *   2. Aplikasi KU Desa    → keuangan (pos dana, setoran kelompok, setor ke Daerah, target)
 *   3. Aplikasi Musyawarah → sesi musyawarah, keputusan & tindak lanjut, laporan dapukan
 *
 *  LANGKAH PERTAMA: jalankan setupDasbor() sekali dari editor, lalu isi ID spreadsheet
 *  KU Desa di menu Pengaturan (atau di Project Settings → Script properties: KU_SS_ID).
 * =====================================================================
 */

const APP = 'Dasbor Imam Desa Candi Badut';
const SESI_DETIK = 6 * 3600;
const ID_AWAL = {
  JAMAAH_SS_ID: '1XxF464yafl6Oi5K4c23K8Y5WZpTiryl4Xjp8IFw_BqI',
  MUSY_SS_ID: '1AbxNLwmcPnyo5YWSFPLlB0VzslP79EPoKeYM5WSay7Y',
  KU_SS_ID: '1f4JMU5ThXkAkKYhzCZ4HT5ZnJL_51ZqEsvyogXox124'  // spreadsheet "KU DESA CB"
};
const KELOMPOK = ['Candi Badut', 'Dinoyo', 'Gasek', 'Landungsari'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function doGet() {
  return HtmlService.createTemplateFromFile('index').evaluate()
    .setTitle(APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ============================ SETUP & LOGIN ============================ */

function setupDasbor() {
  const p = PropertiesService.getScriptProperties();
  Object.keys(ID_AWAL).forEach(function (k) { if (!p.getProperty(k) && ID_AWAL[k]) p.setProperty(k, ID_AWAL[k]); });
  if (!p.getProperty('KOTA')) p.setProperty('KOTA', 'Malang');
  akun_(); // pastikan ada akun admin
  const cek = cekSumber_();
  Logger.log('Setup selesai. Login: admin / imam123 (jika belum pernah diganti). ' + cek);
  return cek;
}

function hash_(pw, salt) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/* ---------- AKUN (disimpan di Script Properties "AKUN") ----------
 * peran: admin  = lihat laporan + pengaturan + kelola akun
 *        lihat  = hanya melihat laporan (mis. Imam Desa, Wakil, Sekretaris) */
const PERAN_DASBOR = { admin: 'Admin', lihat: 'Pembaca' };
function akun_() {
  const p = PropertiesService.getScriptProperties();
  let l = [];
  try { l = JSON.parse(p.getProperty('AKUN') || '[]'); } catch (e) { l = []; }
  if (!l.length) {
    // migrasi dari password tunggal versi lama → akun "admin"
    let salt = p.getProperty('PASSWORD_SALT'), hash = p.getProperty('PASSWORD_HASH');
    if (!salt || !hash) { salt = Utilities.getUuid(); hash = hash_('imam123', salt); }
    l = [{ u: 'admin', nama: 'Administrator', peran: 'admin', salt: salt, hash: hash, aktif: true }];
    simpanAkun_(l);
  }
  return l;
}
function simpanAkun_(l) { PropertiesService.getScriptProperties().setProperty('AKUN', JSON.stringify(l)); }
function publikAkun_(a) { return { u: a.u, nama: a.nama, peran: a.peran, aktif: a.aktif !== false }; }

function login(username, password) {
  if (password === undefined) { password = username; username = 'admin'; } // tampilan lama (hanya password)
  username = String(username || '').trim().toLowerCase();
  const a = akun_().filter(function (x) { return x.u === username; })[0];
  if (!a || a.aktif === false || hash_(String(password || ''), a.salt) !== a.hash) {
    Utilities.sleep(800);
    throw new Error('Username atau password salah.');
  }
  const t = Utilities.getUuid();
  CacheService.getScriptCache().put('D_' + t, a.u, SESI_DETIK);
  const p = PropertiesService.getScriptProperties();
  return { token: t, user: publikAkun_(a), hariIni: Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'), kota: p.getProperty('KOTA') || 'Malang' };
}

/** Cek sesi. adminSaja = true → hanya akun peran admin. Mengembalikan data akun. */
function sesi_(token, adminSaja) {
  const c = CacheService.getScriptCache();
  const u = token && c.get('D_' + token);
  if (!u) throw new Error('SESI_HABIS');
  const a = akun_().filter(function (x) { return x.u === (u === '1' ? 'admin' : u); })[0];
  if (!a || a.aktif === false) { c.remove('D_' + token); throw new Error('SESI_HABIS'); }
  c.put('D_' + token, a.u, SESI_DETIK);
  if (adminSaja && a.peran !== 'admin') throw new Error('Hanya admin yang bisa melakukan ini.');
  return a;
}

function logout(token) { CacheService.getScriptCache().remove('D_' + token); return true; }
function getSaya(token) { return publikAkun_(sesi_(token)); }

function gantiPasswordSaya(token, lama, baru) {
  const a = sesi_(token);
  if (hash_(String(lama || ''), a.salt) !== a.hash) throw new Error('Password lama salah.');
  if (String(baru || '').length < 6) throw new Error('Password baru minimal 6 karakter.');
  const l = akun_(); const x = l.filter(function (y) { return y.u === a.u; })[0];
  x.salt = Utilities.getUuid(); x.hash = hash_(String(baru), x.salt); simpanAkun_(l);
  return 'Password berhasil diganti.';
}

function listAkun(token) { sesi_(token, true); return akun_().map(publikAkun_); }

/** Tambah / ubah akun. d: {u, nama, peran, password, aktif, baru:true} */
function simpanAkun(token, d) {
  const saya = sesi_(token, true);
  d = d || {};
  const u = String(d.u || '').trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(u)) throw new Error('Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah.');
  const nama = String(d.nama || '').trim().slice(0, 60);
  if (!nama) throw new Error('Nama wajib diisi.');
  const peran = PERAN_DASBOR[d.peran] ? d.peran : 'lihat';
  const aktif = d.aktif !== false;
  const pw = String(d.password || '');
  const l = akun_();
  let a = l.filter(function (x) { return x.u === u; })[0];
  if (d.baru && a) throw new Error('Username "' + u + '" sudah dipakai.');
  if (!a) {
    if (pw.length < 6) throw new Error('Password minimal 6 karakter.');
    a = { u: u }; l.push(a);
  }
  if (a.u === saya.u && (peran !== 'admin' || !aktif)) throw new Error('Anda tidak bisa menurunkan peran atau menonaktifkan akun sendiri.');
  a.nama = nama; a.peran = peran; a.aktif = aktif;
  if (pw) { if (pw.length < 6) throw new Error('Password minimal 6 karakter.'); a.salt = Utilities.getUuid(); a.hash = hash_(pw, a.salt); }
  if (!l.some(function (x) { return x.peran === 'admin' && x.aktif !== false; })) throw new Error('Harus ada minimal satu admin aktif.');
  simpanAkun_(l);
  return 'Akun ' + u + ' disimpan.';
}

function hapusAkun(token, u) {
  const saya = sesi_(token, true);
  if (u === saya.u) throw new Error('Tidak bisa menghapus akun sendiri.');
  const l = akun_().filter(function (x) { return x.u !== u; });
  if (!l.some(function (x) { return x.peran === 'admin' && x.aktif !== false; })) throw new Error('Harus ada minimal satu admin aktif.');
  simpanAkun_(l);
  return 'Akun ' + u + ' dihapus.';
}

function getPengaturan(token) {
  sesi_(token, true);
  const p = PropertiesService.getScriptProperties().getProperties();
  return { KU_SS_ID: p.KU_SS_ID || '', JAMAAH_SS_ID: p.JAMAAH_SS_ID || ID_AWAL.JAMAAH_SS_ID, MUSY_SS_ID: p.MUSY_SS_ID || ID_AWAL.MUSY_SS_ID, KOTA: p.KOTA || 'Malang', status: cekSumber_() };
}

function simpanPengaturan(token, d) {
  sesi_(token, true);
  d = d || {};
  const p = PropertiesService.getScriptProperties();
  ['KU_SS_ID', 'JAMAAH_SS_ID', 'MUSY_SS_ID'].forEach(function (k) {
    let v = String(d[k] || '').trim();
    const m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/); if (m) v = m[1];
    if (v) p.setProperty(k, v);
  });
  if (d.KOTA) p.setProperty('KOTA', String(d.KOTA).slice(0, 40));
  CacheService.getScriptCache().removeAll(['DATA_JAMAAH', 'DATA_KU', 'DATA_MUSY']);
  return 'Pengaturan disimpan. ' + cekSumber_();
}

function cekSumber_() {
  const p = PropertiesService.getScriptProperties();
  return [['Jamaah', 'JAMAAH_SS_ID'], ['KU Desa', 'KU_SS_ID'], ['Musyawarah', 'MUSY_SS_ID']].map(function (x) {
    const id = p.getProperty(x[1]);
    if (!id) return x[0] + ': belum diisi';
    try { return x[0] + ': OK (' + SpreadsheetApp.openById(id).getName() + ')'; }
    catch (e) { return x[0] + ': TIDAK BISA DIBUKA'; }
  }).join(' · ');
}

/* ============================ HELPER ============================ */

function tz_() { return Session.getScriptTimeZone() || 'Asia/Jakarta'; }
const BLN_ID = { jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 };

/** Date / "2026-10-08" / "08/10/2026" / "8 Okt 2026" / "29/10/2026 19:24:10" → "2026-10-08" */
function tgl_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (m && BLN_ID[m[2].slice(0, 3).toLowerCase()]) return m[3] + '-' + ('0' + BLN_ID[m[2].slice(0, 3).toLowerCase()]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

function buka_(prop, wajib) {
  const id = PropertiesService.getScriptProperties().getProperty(prop) || ID_AWAL[prop];
  if (!id) { if (wajib) throw new Error('ID spreadsheet ' + prop + ' belum diisi di Pengaturan.'); return null; }
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('Spreadsheet ' + prop + ' tidak bisa dibuka. Pastikan akun pemilik dasbor punya akses.'); }
}

/** Baca sheet → array objek berdasarkan judul kolom (tanpa peduli urutan kolom). */
function baca_(ss, nama) {
  const sh = ss && ss.getSheetByName(nama);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getValues();
  const h = v[0].map(function (x) { return String(x).trim(); });
  const out = [];
  for (let i = 1; i < v.length; i++) {
    if (v[i].every(function (x) { return x === '' || x === null; })) continue;
    const o = {};
    h.forEach(function (k, j) { if (k) o[k] = v[i][j]; });
    out.push(o);
  }
  return out;
}

function bln_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM') : s_(v).slice(0, 7); }
function n_(v) { return typeof v === 'number' ? v : (Number(String(v || '').replace(/[^\d-]/g, '')) || 0); }
function s_(v) { return String(v == null ? '' : v).trim(); }
function cocokBulan_(t, periode) { return t && t.indexOf(periode) === 0; }

/* ============================ API UTAMA ============================ */

/** Semua modul sekaligus untuk 1 periode ("yyyy-MM"). Tiap modul berdiri sendiri: kalau satu sumber gagal, yang lain tetap tampil. */
function getLaporan(token, periode) {
  sesi_(token);
  periode = String(periode || Utilities.formatDate(new Date(), tz_(), 'yyyy-MM'));
  if (!/^\d{4}-\d{2}$/.test(periode)) throw new Error('Periode tidak valid.');
  const hasil = { periode: periode, label: BULAN[Number(periode.substr(5, 2)) - 1] + ' ' + periode.substr(0, 4), dicetak: Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'), kota: PropertiesService.getScriptProperties().getProperty('KOTA') || 'Malang' };
  const modul = { keuangan: lapKeuangan_, kegiatan: lapKegiatan_, musyawarah: lapMusyawarah_, kepengurusan: lapKepengurusan_ };
  Object.keys(modul).forEach(function (k) {
    try { hasil[k] = modul[k](periode); }
    catch (e) { hasil[k] = { error: e.message }; }
  });
  return hasil;
}

/* ============================ 1. KEUANGAN ============================ */

function lapKeuangan_(periode) {
  const ss = buka_('KU_SS_ID', true);
  const pos = {}; baca_(ss, 'Pos').forEach(function (r) { pos[s_(r['Nama'])] = s_(r['Golongan']) || 'Dana Desa'; });
  const posKel = {}; Object.keys(pos).forEach(function (p) { if (pos[p] === 'Kas Kelompok') posKel[p] = true; });
  // status setor kelompok (sama dengan aturan aplikasi KU Desa: setoran kelompok baru masuk Desa setelah "Disetor")
  const bs = {}, statusBulan = {};
  baca_(ss, 'BuktiSetor').forEach(function (r) {
    const b = bln_(r['Bulan']);
    bs[b + '|' + s_(r['Kelompok'])] = s_(r['Status']);
    if (b === periode) statusBulan[s_(r['Kelompok'])] = { status: s_(r['Status']) || 'Draft', total: n_(r['Total']), tanggal: tgl_(r['Tanggal Setor']), penyetor: s_(r['Disetor Oleh']), penerima: s_(r['Diterima Oleh']) };
  });
  const trx = baca_(ss, 'Transaksi').map(function (r) {
    return { id: s_(r['ID']), tanggal: tgl_(r['Tanggal']), jenis: s_(r['Jenis']) === 'Keluar' ? 'Keluar' : 'Masuk', pos: s_(r['Pos']), kategori: s_(r['Kategori']), kelompok: s_(r['Kelompok']), ket: s_(r['Keterangan']), jumlah: n_(r['Jumlah']) };
  }).filter(function (t) {
    if (!t.id || !t.tanggal) return false;
    if ((t.id.indexOf('RJ-') === 0 || t.id.indexOf('SK-') === 0) && !posKel[t.pos]) {
      const ym = (t.id.split('-')[1] || '');
      return bs[ym.substr(0, 4) + '-' + ym.substr(4, 2) + '|' + t.kelompok] === 'Disetor';
    }
    return true;
  });
  const mulai = periode + '-01';
  const per = {};
  Object.keys(pos).forEach(function (p) { per[p] = { pos: p, golongan: pos[p], awal: 0, masuk: 0, keluar: 0 }; });
  let masuk = 0, keluar = 0;
  const masukKat = {}, keluarKat = {}, keluarBesar = [];
  trx.forEach(function (t) {
    if (!per[t.pos]) per[t.pos] = { pos: t.pos, golongan: 'Dana Desa', awal: 0, masuk: 0, keluar: 0 };
    const v = t.jenis === 'Masuk' ? t.jumlah : -t.jumlah;
    if (t.tanggal < mulai) per[t.pos].awal += v;
    else if (cocokBulan_(t.tanggal, periode)) {
      per[t.pos][t.jenis === 'Masuk' ? 'masuk' : 'keluar'] += t.jumlah;
      if (t.kategori === 'Saldo Awal' || t.kategori === 'Pindah Dana') return;
      if (t.jenis === 'Masuk') { masuk += t.jumlah; masukKat[t.kategori] = (masukKat[t.kategori] || 0) + t.jumlah; }
      else { keluar += t.jumlah; keluarKat[t.kategori] = (keluarKat[t.kategori] || 0) + t.jumlah; if (t.kategori !== 'Setor ke Daerah/Pusat') keluarBesar.push(t); }
    }
  });
  const golongan = ['Dana Desa', 'Titipan Daerah/Pusat', 'Kas Khusus', 'Kas Kelompok'].map(function (g) {
    const rows = Object.keys(per).map(function (k) { return per[k]; }).filter(function (p) { return p.golongan === g && (p.awal || p.masuk || p.keluar); })
      .map(function (p) { p.akhir = p.awal + p.masuk - p.keluar; return p; });
    return { nama: g, rows: rows, akhir: rows.reduce(function (a, p) { return a + p.akhir; }, 0), masuk: rows.reduce(function (a, p) { return a + p.masuk; }, 0), keluar: rows.reduce(function (a, p) { return a + p.keluar; }, 0) };
  });
  const toList = function (o) { return Object.keys(o).map(function (k) { return { nama: k, jumlah: o[k] }; }).sort(function (a, b) { return b.jumlah - a.jumlah; }); };
  // setor ke Daerah bulan ini
  const setorDaerah = trx.filter(function (t) { return t.kategori === 'Setor ke Daerah/Pusat' && cocokBulan_(t.tanggal, periode); }).reduce(function (a, t) { return a + t.jumlah; }, 0);
  // target (Jatah Desa, Jatah Daerah, GSBI)
  const target = {};
  baca_(ss, 'Target').forEach(function (r) {
    const prog = s_(r['Program']); if (!prog) return;
    const g = target[prog] = target[prog] || { program: prog, kategori: s_(r['Kategori']), target: 0, realisasi: 0, mulai: '9999', selesai: '0000', kelompok: [] };
    const mu = bln_(r['Mulai (yyyy-mm)']), se = bln_(r['Selesai (yyyy-mm)']);
    if (mu && mu < g.mulai) g.mulai = mu; if (se && se > g.selesai) g.selesai = se;
    g.kelompok.push({ kelompok: s_(r['Kelompok']), target: n_(r['Target']), realisasi: 0 });
    g.target += n_(r['Target']);
  });
  const semuaTrx = baca_(ss, 'Transaksi');
  Object.keys(target).forEach(function (k) {
    const g = target[k];
    semuaTrx.forEach(function (r) {
      const t = tgl_(r['Tanggal']).slice(0, 7);
      if (s_(r['Jenis']) !== 'Masuk' || s_(r['Kategori']) !== g.kategori || t < g.mulai || t > g.selesai || t > periode) return;
      const kk = g.kelompok.filter(function (x) { return x.kelompok === s_(r['Kelompok']); })[0];
      if (kk) { kk.realisasi += n_(r['Jumlah']); g.realisasi += n_(r['Jumlah']); }
    });
    g.persen = g.target ? g.realisasi / g.target * 100 : 0;
  });
  const kelompokSetor = KELOMPOK.map(function (k) { return Object.assign({ kelompok: k, status: '', total: 0 }, statusBulan[k] || {}); });
  return {
    golongan: golongan, masuk: masuk, keluar: keluar, setorDaerah: setorDaerah,
    saldoDesa: golongan[0].akhir, titipan: golongan[1].akhir, kasKhusus: golongan[2].akhir,
    masukKat: toList(masukKat).slice(0, 8), keluarKat: toList(keluarKat).slice(0, 8),
    keluarBesar: keluarBesar.sort(function (a, b) { return b.jumlah - a.jumlah; }).slice(0, 5),
    kelompokSetor: kelompokSetor, target: Object.keys(target).map(function (k) { return target[k]; })
  };
}

/* ============================ 2. KEGIATAN ============================ */

function lapKegiatan_(periode) {
  const ss = buka_('JAMAAH_SS_ID', true);
  const urut = { Hadir: 3, Ijin: 2, Sakit: 2, Alpha: 1 };
  // gabung per acara+tanggal per orang (acara 2 sesi: cukup hadir di salah satu)
  const acara = {};
  const lalu = periodeLalu_(periode);
  const kelLalu = {};
  const presensi = baca_(ss, 'Presensi');
  // Asrama Al-Qur'an: banyak sesi & bisa 2 hari berturut-turut → dihitung 1 acara (tanggal hari pertama).
  // Hadir di salah satu sesi (status Kurang / Cukup / Lebih di Aplikasi Jamaah) = Hadir, bukan alpha.
  const ASRAMA = /asrama/i, awalBlok = {};
  presensi.filter(function (r) { return ASRAMA.test(s_(r['Nama Acara'])); }).map(function (r) { return s_(r['Nama Acara']) + '|' + tgl_(r['Tanggal']); })
    .filter(function (v, i, a) { return v.split('|')[1] && a.indexOf(v) === i; }).sort()
    .forEach(function (k) { const p = k.split('|'); const kemarin = p[0] + '|' + tambahHari_(p[1], -1); awalBlok[k] = awalBlok[kemarin] || p[1]; });
  presensi.forEach(function (r) {
    let t = tgl_(r['Tanggal']);
    const st = s_(r['Kehadiran']);
    if (/bukan giliran/i.test(st)) return; // tidak wajib hadir → tidak dihitung
    if (ASRAMA.test(s_(r['Nama Acara']))) t = awalBlok[s_(r['Nama Acara']) + '|' + t] || t;
    const bln = t.slice(0, 7);
    if (bln !== periode && bln !== lalu) return;
    const st2 = /hadir/i.test(st) ? 'Hadir' : /ijin|izin/i.test(st) ? 'Ijin' : /sakit/i.test(st) ? 'Sakit' : 'Alpha';
    const nama = s_(r['Nama Acara']), kel = s_(r['Kelompok']), org = s_(r['ID Jamaah']) || s_(r['Nama Peserta']);
    if (bln === lalu) { const kk = kelLalu[org + '|' + nama + '|' + t] ; if (!kk || urut[st2] > urut[kk.st]) kelLalu[org + '|' + nama + '|' + t] = { st: st2, kel: kel }; return; }
    const key = nama + '|' + t;
    const a = acara[key] = acara[key] || { acara: nama, tanggal: t, org: {} };
    const lama = a.org[org];
    if (!lama || urut[st2] > urut[lama.st]) a.org[org] = { st: st2, kel: kel, nama: s_(r['Nama Peserta']) };
  });
  // "perlu diterobosi" hanya menghitung acara berjenis Terpusat (sheet JenisAcara); acara per kelompok tidak dihitung
  const terpusat = {};
  baca_(ss, 'JenisAcara').forEach(function (r) { if (/terpusat/i.test(s_(r['Jenis']))) terpusat[s_(r['Acara']).toLowerCase()] = true; });
  // hanya pengurus berdapukan di formasi Desa (Susunan Pengurus, Formasi = desa)
  const namaDap = {}; baca_(ss, 'Acuan Kepengurusan').forEach(function (r) { namaDap[s_(r['ID'])] = s_(r['Dapukan']); });
  const pengDesa = {};
  baca_(ss, 'Susunan Pengurus').forEach(function (r) {
    if (s_(r['Formasi']).toLowerCase() !== 'desa' || !s_(r['Nama'])) return;
    const dp = namaDap[s_(r['ID Dapukan'])] || '';
    [s_(r['ID Jamaah']), 'N|' + s_(r['Nama']).toLowerCase()].forEach(function (k) {
      if (!k || k === 'N|') return; const l = pengDesa[k] = pengDesa[k] || []; if (dp && l.indexOf(dp) < 0) l.push(dp);
    });
  });
  const isPeng = function (o, nama) { return !!(pengDesa[o] || pengDesa['N|' + s_(nama).toLowerCase()]); };
  const perKel = {}; KELOMPOK.forEach(function (k) { perKel[k] = { kelompok: k, hadir: 0, total: 0 }; });
  const absen = {};
  const daftar = Object.keys(acara).map(function (k) {
    const a = acara[k]; const c = { Hadir: 0, Ijin: 0, Sakit: 0, Alpha: 0 }, pd = { Hadir: 0, Ijin: 0, Sakit: 0, Alpha: 0 };
    Object.keys(a.org).forEach(function (o) {
      const x = a.org[o]; c[x.st]++; if (isPeng(o, x.nama)) pd[x.st]++;
      if (perKel[x.kel]) { perKel[x.kel].total++; if (x.st === 'Hadir') perKel[x.kel].hadir++; }
      if (x.st === 'Alpha' && terpusat[a.acara.toLowerCase()]) { const ab = absen[o] = absen[o] || { nama: x.nama, kelompok: x.kel, alpha: 0, rincian: [] }; ab.alpha++; ab.rincian.push({ acara: a.acara, tanggal: a.tanggal }); }
    });
    const tot = c.Hadir + c.Ijin + c.Sakit + c.Alpha;
    const pt = pd.Hadir + pd.Ijin + pd.Sakit + pd.Alpha;
    return { acara: a.acara, tanggal: a.tanggal, hadir: c.Hadir, ijin: c.Ijin + c.Sakit, alpha: c.Alpha, total: tot, persen: tot ? c.Hadir / tot * 100 : 0,
      pengurus: { hadir: pd.Hadir, ijin: pd.Ijin + pd.Sakit, alpha: pd.Alpha, total: pt, persen: pt ? pd.Hadir / pt * 100 : null } };
  }).sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; });
  // bulan lalu per kelompok (pembanding)
  const kl = {}; KELOMPOK.forEach(function (k) { kl[k] = { h: 0, t: 0 }; });
  Object.keys(kelLalu).forEach(function (k) { const x = kelLalu[k]; if (kl[x.kel]) { kl[x.kel].t++; if (x.st === 'Hadir') kl[x.kel].h++; } });
  const kelompok = KELOMPOK.map(function (k) {
    const p = perKel[k]; const now = p.total ? p.hadir / p.total * 100 : 0; const prev = kl[k].t ? kl[k].h / kl[k].t * 100 : null;
    return { kelompok: k, persen: now, total: p.total, lalu: prev, selisih: prev == null ? null : now - prev };
  });
  // jadwal bulan ini vs yang ada presensinya
  const terlaksana = {}; daftar.forEach(function (a) { terlaksana[a.acara + '|' + a.tanggal] = true; });
  const jadwal = baca_(ss, 'JadwalAcara').map(function (r) { return { acara: s_(r['Nama Acara']), tanggal: tgl_(r['Tanggal']), tempat: s_(r['Tempat']), materi: s_(r['Materi']), petugas: s_(r['Petugas']) }; })
    .filter(function (j) { return cocokBulan_(j.tanggal, periode) && j.acara; })
    .sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; })
    .map(function (j) { j.presensi = !!terlaksana[j.acara + '|' + j.tanggal]; return j; });
  // yang ditampilkan hanya jadwal yang tersisa (hari ini dan sesudahnya)
  const hariIni = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  // Periode bulan mengikuti aturan minggu di Aplikasi Jamaah: Minggu Ke-1 dimulai hari Ahad pertama setelah tanggal 1,
  // jadi Minggu Ke-4 bisa masuk awal bulan berikutnya (mis. November: 8 Nov – 5 Des).
  const pAwal = awalPeriode_(periode), pAkhir = tambahHari_(awalPeriode_(periodeBerikut_(periode)), -1);
  const mulaiSisa = hariIni > pAwal ? hariIni : pAwal;
  const jadwalSisa = baca_(ss, 'JadwalAcara').map(function (r) { return { acara: s_(r['Nama Acara']), tanggal: tgl_(r['Tanggal']), tempat: s_(r['Tempat']), materi: s_(r['Materi']) }; })
    .filter(function (j) { return j.acara && j.tanggal && j.tanggal >= mulaiSisa && j.tanggal <= pAkhir; })
    .sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : (a.acara < b.acara ? -1 : 1); })
    .filter(function (j, i, a) { return !i || j.acara !== a[i - 1].acara || j.tanggal !== a[i - 1].tanggal; }) // buang baris kembar
    .map(function (j) { j.minggu = Math.min(5, Math.floor(selisihHari_(pAwal, j.tanggal) / 7) + 1); return j; });
  // tabel "Kehadiran tiap acara" & rata-rata: hanya acara Terpusat (sheet JenisAcara)
  const daftarPusat = daftar.filter(function (a) { return terpusat[a.acara.toLowerCase()]; });
  const totH = daftarPusat.reduce(function (a, x) { return a + x.hadir; }, 0), totT = daftarPusat.reduce(function (a, x) { return a + x.total; }, 0);
  return {
    jumlahAcara: daftarPusat.length, rataHadir: totT ? totH / totT * 100 : 0, acara: daftarPusat, kelompok: kelompok, jadwal: jadwalSisa, jadwalTotal: jadwal.length, jadwalAda: jadwal.filter(function (j) { return j.presensi; }).length, hariIni: hariIni, periodeAwal: pAwal, periodeAkhir: pAkhir,
    seringAbsen: Object.keys(absen).map(function (k) {
      const d = pengDesa[k] || pengDesa['N|' + s_(absen[k].nama).toLowerCase()];
      return d ? Object.assign({ dapukan: d.join(', ') }, absen[k]) : null;
    }).filter(function (x) { return x && x.alpha >= 3; }).map(function (x) { x.rincian.sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; }); return x; }).sort(function (a, b) { return b.alpha - a.alpha; })
  };
}

function periodeBerikut_(p) { let y = Number(p.substr(0, 4)), m = Number(p.substr(5, 2)) + 1; if (m > 12) { m = 1; y++; } return y + '-' + ('0' + m).slice(-2); }
/** Ahad pertama setelah tanggal 1 → awal Minggu Ke-1 (aturan jadwal Aplikasi Jamaah). */
function awalPeriode_(p) { const d = new Date(Number(p.substr(0, 4)), Number(p.substr(5, 2)) - 1, 2); while (d.getDay() !== 0) d.setDate(d.getDate() + 1); return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd'); }
function selisihHari_(a, b) { const x = a.split('-').map(Number), y = b.split('-').map(Number); return Math.round((new Date(y[0], y[1] - 1, y[2]) - new Date(x[0], x[1] - 1, x[2])) / 864e5); }
function periodeLalu_(p) { let y = Number(p.substr(0, 4)), m = Number(p.substr(5, 2)) - 1; if (m < 1) { m = 12; y--; } return y + '-' + ('0' + m).slice(-2); }

/* ============================ 3. MUSYAWARAH ============================ */

function lapMusyawarah_(periode) {
  const ss = buka_('MUSY_SS_ID', true);
  const hariIni = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  const jamStr = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'HH:mm') : s_(v); };
  // ---- sesi (sheet Identitas) ----
  const sesi = {}, urut = [];
  const sesiKey = function (nama, tgl) { return nama + '|' + tgl; };
  const ambilSesi = function (nama, tgl) {
    const k = sesiKey(nama, tgl);
    if (!sesi[k]) { sesi[k] = { nama: nama, tanggal: tgl, jam: '', tempat: '', notulis: '', pimpinan: '', pengambil: '', usulan: [], laporan: [], hadir: null, wajib: 0, peserta: [] }; urut.push(k); }
    return sesi[k];
  };
  baca_(ss, 'Identitas').forEach(function (r) {
    const nama = s_(r['Nama Musyawarah']), t = tgl_(r['Tanggal']);
    if (!nama || !t) return;
    const x = ambilSesi(nama, t);
    // sesi ganda di hari yang sama: ambil yang datanya paling lengkap
    if (!x.pimpinan || s_(r['Pimpinan'])) Object.assign(x, { jam: jamStr(r['Jam']) || x.jam, tempat: s_(r['Tempat']) || x.tempat, notulis: s_(r['Notulis']) || x.notulis, pimpinan: s_(r['Pimpinan']) || x.pimpinan, pengambil: s_(r['Pengambil Keputusan']) || x.pengambil });
  });
  // ---- peserta wajib ----
  const wajib = {};
  baca_(ss, 'Peserta').forEach(function (r) { s_(r['Nama Musyawarah']).split(',').forEach(function (m) { m = m.trim(); if (m) wajib[m] = (wajib[m] || 0) + 1; }); });
  // ---- presensi ----
  baca_(ss, 'Presensi').forEach(function (r) {
    const t = tgl_(r['Tanggal Sesi']), nm = s_(r['Nama Musyawarah']);
    if (!t || !nm || !sesi[sesiKey(nm, t)]) return;
    const x = sesi[sesiKey(nm, t)];
    const st = s_(r['Column 2']) || s_(r['Kehadiran']) || 'Hadir';
    x.peserta.push({ nama: s_(r['Nama Peserta']), dapukan: s_(r['Column 1']), status: st });
    x.hadir = (x.hadir || 0) + (/hadir/i.test(st) ? 1 : 0);
  });
  // ---- usulan & keputusan ----
  const selesai = function (a) { return /selesai|done|sudah/i.test(a); };
  const semua = [];
  baca_(ss, 'DataUsulan').forEach(function (r) {
    const judul = s_(r['Judul']); if (!judul) return;
    const st = s_(r['Status']), aksi = s_(r['Aksi']) || 'Belum';
    const u = {
      musyawarah: s_(r['Nama Musyawarah']), judul: judul, pengusul: s_(r['Pengusul']), dapukan: s_(r['Dapukan']),
      dibahas: /sudah|terbahas/i.test(st), status: st, uraian: s_(r['Uraian']), keputusan: s_(r['Keputusan']),
      deadline: tgl_(r['Deadline']), pic: s_(r['PIC']), aksi: aksi, tanggal: tgl_(r['Tanggal'])
    };
    u.selesai = selesai(aksi);
    u.terlambat = u.dibahas && !!u.keputusan && !u.selesai && !!u.deadline && u.deadline < hariIni;
    semua.push(u);
    if (u.tanggal) ambilSesi(u.musyawarah, u.tanggal).usulan.push(u);
  });
  // ---- laporan dapukan ----
  baca_(ss, 'Laporan').forEach(function (r) {
    const isi = s_(r['Isi Laporan']); if (!isi) return;
    const t = tgl_(r['Tanggal Sesi']) || tgl_(r['Tanggal']), nm = s_(r['Nama Musyawarah']);
    if (t) ambilSesi(nm, t).laporan.push({ nama: s_(r['Nama']), dapukan: s_(r['Dapukan']), isi: isi });
  });
  const hasil = urut.map(function (k) { const x = sesi[k]; x.wajib = wajib[x.nama] || 0; return x; })
    .filter(function (x) { return x.nama; })
    .sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : (a.nama < b.nama ? -1 : 1); });
  const keputusan = semua.filter(function (x) { return x.dibahas && x.keputusan; });
  const terlambat = keputusan.filter(function (x) { return x.terlambat; }).sort(function (a, b) { return a.deadline < b.deadline ? -1 : 1; });
  const belumDibahas = semua.filter(function (x) { return !x.dibahas; });
  return {
    hasil: hasil, terlambat: terlambat, belumDibahas: belumDibahas,
    jenis: hasil.map(function (x) { return x.nama; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(),
    sesiBulan: hasil.filter(function (x) { return cocokBulan_(x.tanggal, periode); }).length,
    ringkas: { totalKeputusan: keputusan.length, selesai: keputusan.filter(function (x) { return x.selesai; }).length, terlambat: terlambat.length, belumDibahas: belumDibahas.length }
  };
}

function tambahHari_(t, n) { const p = t.split('-').map(Number); return Utilities.formatDate(new Date(p[0], p[1] - 1, p[2] + n), tz_(), 'yyyy-MM-dd'); }

/* ============================ 4. KEPENGURUSAN & JAMAAH ============================ */

function lapKepengurusan_(periode) {
  const ss = buka_('JAMAAH_SS_ID', true);
  // jamaah per kelompok x kategori
  const kat = {}, kel = {}; let total = 0;
  baca_(ss, 'Jamaah').forEach(function (r) {
    if (!s_(r['Nama'])) return;
    total++;
    const k = s_(r['Kelompok']) || '-', c = s_(r['Kategori']) || '-';
    kel[k] = kel[k] || {}; kel[k][c] = (kel[k][c] || 0) + 1; kat[c] = true;
  });
  const kategori = Object.keys(kat);
  // ---- formasi kepengurusan (sama seperti halaman Kepengurusan di Aplikasi Jamaah) ----
  // "Acuan Kepengurusan" = cetakan dapukan per formasi (desa / ibu / yayasan / kelompok).
  // "Susunan Pengurus"   = nama pengisi; formasi kelompok ditulis "kelompok:Candi Badut" dst.
  const acuan = baca_(ss, 'Acuan Kepengurusan').map(function (r, i) {
    return { id: s_(r['ID']), bagian: s_(r['Bagian']) || 'Lainnya', dapukan: s_(r['Dapukan']), induk: s_(r['Induk']), urutan: n_(r['Urutan']) || 999, formasi: s_(r['Formasi']).toLowerCase(), jumlah: n_(r['Jumlah']), baris: i };
  }).filter(function (a) { return a.id && a.dapukan; })
    .sort(function (a, b) { return a.urutan - b.urutan || a.baris - b.baris; });
  const isi = {};
  baca_(ss, 'Susunan Pengurus').forEach(function (r) {
    const id = s_(r['ID Dapukan']); if (!id || !s_(r['Nama'])) return;
    const k = id + '|' + s_(r['Formasi']).toLowerCase();
    (isi[k] = isi[k] || []).push({ nama: s_(r['Nama']), kelompok: s_(r['Kelompok']), peran: s_(r['Peran']), urutan: n_(r['Urutan']) });
  });
  Object.keys(isi).forEach(function (k) { isi[k].sort(function (a, b) { return a.urutan - b.urutan; }); });
  // daftar tab: Desa, Ibu Ibu, Yayasan, lalu tiap kelompok; formasi lain (kalau ada) di belakang
  const LABEL = { desa: 'Desa', ibu: 'Ibu Ibu', yayasan: 'Yayasan' };
  const tab = [];
  ['desa', 'ibu', 'yayasan'].forEach(function (f) { tab.push({ kunci: f, cetakan: f, label: LABEL[f], judul: 'Pengurus ' + (f === 'ibu' ? 'Ibu Ibu Desa' : f === 'yayasan' ? 'Yayasan' : 'Desa') }); });
  KELOMPOK.forEach(function (k) { tab.push({ kunci: 'kelompok:' + k.toLowerCase(), cetakan: 'kelompok', label: k, judul: 'Pengurus Kelompok ' + k }); });
  acuan.forEach(function (a) {
    if (a.formasi === 'kelompok' || tab.some(function (t) { return t.cetakan === a.formasi; })) return;
    const nm = a.formasi ? a.formasi.charAt(0).toUpperCase() + a.formasi.slice(1) : 'Umum';
    tab.push({ kunci: a.formasi, cetakan: a.formasi, label: nm, judul: 'Pengurus ' + nm });
  });
  const kosong = []; let slot = 0, terisi = 0;
  const daftarFormasi = tab.map(function (t) {
    const baris = acuan.filter(function (a) { return a.formasi === t.cetakan; });
    const byId = {}; baris.forEach(function (a) { byId[a.id] = { dapukan: a.dapukan, orang: isi[a.id + '|' + t.kunci] || [], jumlah: a.jumlah, anak: [], induk: a.induk, bagian: a.bagian }; });
    const bagian = [], urutB = {};
    baris.forEach(function (a) {
      const d = byId[a.id];
      if (a.induk && byId[a.induk] && a.induk !== a.id) { byId[a.induk].anak.push(d); return; }
      if (!urutB[a.bagian]) { urutB[a.bagian] = { bagian: a.bagian, dapukan: [] }; bagian.push(urutB[a.bagian]); }
      urutB[a.bagian].dapukan.push(d);
    });
    let fSlot = 0, fIsi = 0;
    const hitung = function (d, bag) {
      // dapukan induk yang punya anak & tanpa nama = judul saja, bukan posisi kosong
      if (!(d.anak.length && !d.orang.length)) {
        d.kurang = Math.max(0, Math.max(1, d.jumlah || 1) - d.orang.length);
        fSlot += Math.max(1, d.jumlah || 1); fIsi += Math.min(d.orang.length, Math.max(1, d.jumlah || 1));
        if (d.kurang) kosong.push({ formasi: t.label, bagian: bag, dapukan: d.dapukan, kurang: d.kurang });
      } else d.kurang = 0;
      d.anak.forEach(function (x) { hitung(x, bag); });
      delete d.induk; delete d.bagian; delete d.jumlah;
    };
    bagian.forEach(function (b) { b.dapukan.forEach(function (d) { hitung(d, b.bagian); }); });
    slot += fSlot; terisi += fIsi;
    return { kunci: t.kunci, label: t.label, judul: t.judul, slot: fSlot, terisi: fIsi, bagian: bagian };
  }).filter(function (f) { return f.bagian.length; });
  // petugas bulan ini
  const bln = BULAN[Number(periode.substr(5, 2)) - 1], th = periode.substr(0, 4);
  const pet = {};
  baca_(ss, 'Petugas').forEach(function (r) {
    if (s_(r['Bulan']).toLowerCase() !== bln.toLowerCase() || s_(r['Tahun']) !== th) return;
    const a = s_(r['Nama Acara']); (pet[a] = pet[a] || []).push({ job: s_(r['Nama Job']), nama: s_(r['Nama Personal']) });
  });
  return {
    jamaah: { total: total, kategori: kategori, kelompok: Object.keys(kel).sort(function (a, b) { return KELOMPOK.indexOf(a) - KELOMPOK.indexOf(b); }).map(function (k) { return { kelompok: k, per: kel[k], total: Object.keys(kel[k]).reduce(function (a, c) { return a + kel[k][c]; }, 0) }; }) },
    pengurus: { slot: slot, terisi: terisi, formasi: daftarFormasi, kosong: kosong },
    petugas: Object.keys(pet).map(function (a) { return { acara: a, tugas: pet[a] }; })
  };
}
