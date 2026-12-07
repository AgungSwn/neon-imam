/*
 * PENGGANTI LAYANAN GOOGLE APPS SCRIPT (berjalan di dalam "vm" Node.js)
 * --------------------------------------------------------------------
 * Berkas ini membuat ulang SpreadsheetApp, PropertiesService, CacheService,
 * LockService, Utilities, HtmlService, ContentService, ScriptApp, DriveApp,
 * Session dan Logger, tetapi datanya disimpan di PostgreSQL (Neon).
 *
 * Kode Code.gs asli tetap dipakai apa adanya. Semua perubahan dicatat di
 * __PERUBAHAN__ lalu ditulis ke database oleh lib/mesin.js setelah fungsi selesai.
 *
 * __H (host) disediakan oleh lib/mesin.js. Jangan memakai fitur Node di sini.
 */
(function (G) {
  'use strict';
  var H = G.__H;
  var TZ = H.tz;
  var P = G.__PERUBAHAN__ = { lembar: {}, hapusLembar: [], props: {}, propsHapus: {}, cache: {}, cacheHapus: {}, berkas: [], ada: false };

  function tandaiTulis() { P.ada = true; }
  function salinArr(a) { return Array.prototype.slice.call(a); }
  function errPerlu(jenis, nama) {
    H.perlu(jenis, nama);
    var e = new Error('__PERLU_DATA__ ' + jenis + ':' + nama);
    e.__perlu = true;
    return e;
  }

  // ------------------------------------------------------------------
  // TANGGAL (meniru Utilities.formatDate / SimpleDateFormat)
  // ------------------------------------------------------------------
  var BULAN_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var HARI_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var fmtCache = {};
  function bagianTanggal(d, tz) {
    tz = tz || TZ;
    if (tz === TZ && H.tzProses === TZ) {
      // Jalur cepat: zona waktu proses = zona aplikasi
      return { y: d.getFullYear(), M: d.getMonth() + 1, d: d.getDate(), H: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), S: d.getMilliseconds(), w: d.getDay() };
    }
    if (tz === 'GMT' || tz === 'UTC' || tz === 'Etc/GMT') tz = 'UTC';
    var f = fmtCache[tz];
    if (!f) {
      try {
        f = fmtCache[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
      } catch (e) { f = fmtCache[tz] = bagianTanggal.utc || (bagianTanggal.utc = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' })); }
    }
    var o = {};
    f.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    var w = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday);
    return { y: Number(o.year), M: Number(o.month), d: Number(o.day), H: Number(o.hour) % 24, m: Number(o.minute), s: Number(o.second), S: d.getTime() % 1000 < 0 ? 0 : d.getTime() % 1000, w: w };
  }
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function formatTanggal(d, tz, pola) {
    if (!(d && typeof d.getTime === 'function') || isNaN(d.getTime())) throw new Error('Tanggal tidak valid untuk formatDate.');
    var b = bagianTanggal(d, tz), out = '', i = 0;
    pola = String(pola);
    while (i < pola.length) {
      var c = pola[i];
      if (c === "'") {
        var j = pola.indexOf("'", i + 1);
        if (j === i + 1) { out += "'"; i += 2; continue; }
        if (j < 0) j = pola.length;
        out += pola.slice(i + 1, j); i = j + 1; continue;
      }
      if (!/[A-Za-z]/.test(c)) { out += c; i++; continue; }
      var k = i; while (k < pola.length && pola[k] === c) k++;
      var n = k - i; i = k;
      switch (c) {
        case 'y': case 'Y': case 'u': if (c === 'u') { out += String(b.w === 0 ? 7 : b.w); break; } out += n === 2 ? pad(b.y % 100, 2) : pad(b.y, n); break;
        case 'M': case 'L': out += n >= 4 ? BULAN_EN[b.M - 1] : n === 3 ? BULAN_EN[b.M - 1].slice(0, 3) : pad(b.M, n); break;
        case 'd': out += pad(b.d, n); break;
        case 'H': out += pad(b.H, n); break;
        case 'k': out += pad(b.H === 0 ? 24 : b.H, n); break;
        case 'h': out += pad(b.H % 12 === 0 ? 12 : b.H % 12, n); break;
        case 'K': out += pad(b.H % 12, n); break;
        case 'm': out += pad(b.m, n); break;
        case 's': out += pad(b.s, n); break;
        case 'S': out += pad(b.S, 3).slice(0, Math.max(n, 3)); break;
        case 'E': out += n >= 4 ? HARI_EN[b.w] : HARI_EN[b.w].slice(0, 3); break;
        case 'a': out += b.H < 12 ? 'AM' : 'PM'; break;
        case 'z': case 'Z': case 'X': out += '+0700'; break;
        case 'D': {
          var awal = Date.UTC(b.y, 0, 1), kini = Date.UTC(b.y, b.M - 1, b.d);
          out += pad(Math.round((kini - awal) / 864e5) + 1, n); break;
        }
        default: out += new Array(n + 1).join(c);
      }
    }
    return out;
  }
  // Tanggal tengah malam (zona aplikasi) untuk y-M-d.
  function tanggalLokal(y, M, d, h, mi, s) {
    if (H.tzProses === TZ) return new Date(y, M - 1, d, h || 0, mi || 0, s || 0);
    var guess = Date.UTC(y, M - 1, d, h || 0, mi || 0, s || 0);
    for (var t = 0; t < 2; t++) {
      var b = bagianTanggal(new Date(guess), TZ);
      var seharusnya = Date.UTC(y, M - 1, d, h || 0, mi || 0, s || 0);
      var didapat = Date.UTC(b.y, b.M - 1, b.d, b.H, b.m, b.s);
      guess += seharusnya - didapat;
    }
    return new Date(guess);
  }

  // ------------------------------------------------------------------
  // SEL: penyimpanan nilai
  //   ''|string|number|boolean  -> apa adanya
  //   {d: ISO, f?: tampilan}     -> tanggal
  //   {n: angka, f: tampilan}    -> angka dengan tampilan khusus (hasil impor)
  // ------------------------------------------------------------------
  function selKosong(c) { return c === '' || c === null || c === undefined; }
  function dekode(c) {
    if (c === null || c === undefined) return '';
    if (typeof c === 'object') {
      if (c.d !== undefined) return new Date(c.d);
      if (c.n !== undefined) return c.n;
      return '';
    }
    return c;
  }
  function tampilAngka(n) {
    if (Number.isInteger(n)) return String(n);
    return String(Number(n.toPrecision(12)));
  }
  function tampilTanggal(d) {
    var b = bagianTanggal(d, TZ);
    if (b.H === 0 && b.m === 0 && b.s === 0) return pad(b.d, 2) + '/' + pad(b.M, 2) + '/' + b.y;
    return pad(b.d, 2) + '/' + pad(b.M, 2) + '/' + b.y + ' ' + pad(b.H, 2) + ':' + pad(b.m, 2) + ':' + pad(b.s, 2);
  }
  function tampil(c) {
    if (c === null || c === undefined) return '';
    if (typeof c === 'object') {
      if (c.f !== undefined && c.f !== null) return String(c.f);
      if (c.d !== undefined) return tampilTanggal(new Date(c.d));
      if (c.n !== undefined) return tampilAngka(c.n);
      return '';
    }
    if (typeof c === 'number') return tampilAngka(c);
    if (typeof c === 'boolean') return c ? 'TRUE' : 'FALSE';
    return String(c);
  }
  var RE_ANGKA = /^-?(0|[1-9]\d{0,14})(\.\d+)?$/;
  var RE_TGL = /^(\d{4})-(\d{2})-(\d{2})$/;
  var RE_TGLJAM = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
  // Meniru Google Sheets: teks yang berupa angka / tanggal ISO otomatis jadi angka / tanggal,
  // kecuali kolom berformat teks (@) atau diawali tanda petik (').
  function enkode(v, teks) {
    if (v === null || v === undefined) return '';
    if (Object.prototype.toString.call(v) === '[object Date]') {
      var t = v.getTime();
      if (isNaN(t)) return '';
      return { d: t };
    }
    if (typeof v === 'number') return isFinite(v) ? v : '#NUM!';
    if (typeof v === 'boolean') return v;
    var s = String(v);
    if (teks) return s;
    if (s.charAt(0) === "'") return s.slice(1);
    if (RE_ANGKA.test(s)) return Number(s);
    var m = s.match(RE_TGL);
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31) {
      return { d: tanggalLokal(+m[1], +m[2], +m[3]).getTime(), f: s };
    }
    m = s.match(RE_TGLJAM);
    if (m) return { d: tanggalLokal(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(), f: s };
    return s;
  }

  // ------------------------------------------------------------------
  // A1
  // ------------------------------------------------------------------
  function hurufKeKolom(h) { var n = 0; h = h.toUpperCase(); for (var i = 0; i < h.length; i++) n = n * 26 + (h.charCodeAt(i) - 64); return n; }
  function kolomKeHuruf(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function parseA1(a1, sh) {
    a1 = String(a1).replace(/\$/g, '').trim();
    if (a1.indexOf('!') >= 0) a1 = a1.split('!').pop();
    var bag = a1.split(':');
    function satu(p) { var m = p.match(/^([A-Za-z]*)(\d*)$/); if (!m) throw new Error('Rentang tidak ditemukan: ' + a1); return { c: m[1] ? hurufKeKolom(m[1]) : 0, r: m[2] ? Number(m[2]) : 0 }; }
    var a = satu(bag[0]), b = bag[1] ? satu(bag[1]) : a;
    var maksBaris = Math.max(sh.getLastRow(), 1), maksKol = Math.max(sh.getLastColumn(), 1);
    var r1 = a.r || 1, r2 = b.r || (a.r && bag.length === 1 ? a.r : maksBaris);
    var c1 = a.c || 1, c2 = b.c || (a.c && bag.length === 1 ? a.c : maksKol);
    var r = { r: Math.min(r1, r2), c: Math.min(c1, c2), nr: Math.abs(r2 - r1) + 1, nc: Math.abs(c2 - c1) + 1 };
    r.kolomPenuh = !a.r && !b.r;
    return r;
  }

  // ------------------------------------------------------------------
  // PROXY: metode tampilan (warna, lebar kolom, dll.) diabaikan saja
  // ------------------------------------------------------------------
  var ABAIKAN = /^(set(Font|Background|Border|Horizontal|Vertical|Wrap|TextStyle|TextRotation|Note|Notes|DataValidation|Column|Row|Frozen|Tab|ShowHyperlink|RichText|Conditional|HiddenValue)|merge|unmerge|breakApart|activate|autoResize|hide|show|unhide|protect|clearFormat|clearFormats|clearNote|clearNotes|clearDataValidations|insertCheckboxes|removeCheckboxes|setFrozen|freeze|setName$)/;
  function bungkus(obj, jenis) {
    return new Proxy(obj, {
      get: function (t, k) {
        if (k in t) return t[k];
        if (typeof k !== 'string') return undefined;
        if (ABAIKAN.test(k)) return function () { return t.__proxy || t; };
        if (k === 'toString') return function () { return jenis; };
        return function () { throw new Error('Fitur Spreadsheet "' + jenis + '.' + k + '" belum didukung di versi Vercel.'); };
      }
    });
  }

  // ------------------------------------------------------------------
  // LEMBAR (Sheet)
  // ------------------------------------------------------------------
  var SS;            // spreadsheet tunggal
  var lembarPeta = {};  // nama -> Lembar (yang sudah dibuka)
  var daftarNama = salinArr(H.daftarLembar());  // urutan lembar

  function Lembar(nama, data, baru) {
    this._nama = nama;
    this._asal = baru ? null : nama;
    this._baru = !!baru;
    this._rows = data ? salinArr(data.rows) : [];
    var meta = data && data.meta ? JSON.parse(JSON.stringify(data.meta)) : {};
    this._meta = { teks: meta.teks || [], selTeks: meta.selTeks || {} };
    this._kotor = {};      // indeks baris yang diubah
    this._struk = !!baru;  // perlu tulis ulang penuh
    this._metaUbah = false;
    this._lr = -1; this._lc = -1;
    this.__asli = this;
    this.__proxy = bungkus(this, 'Sheet');
  }
  Lembar.prototype._catat = function () {
    if (this._bacaSaja) throw new Error('Data "' + this._nama + '" milik aplikasi lain dan hanya bisa dibaca dari dasbor.');
    tandaiTulis();
    P.lembar[this._nama] = this.__asli;
  };
  Lembar.prototype._barisTulis = function (i) {
    if (!this._kotor[i]) {
      var lama = this._rows[i];
      this._rows[i] = lama ? salinArr(lama) : [];
      this._kotor[i] = true;
    }
    while (this._rows.length < i) this._rows.push([]);
    this._catat();
    return this._rows[i];
  };
  Lembar.prototype._teks = function (r, c) {
    return this._meta.teks.indexOf(c) >= 0 || !!this._meta.selTeks[r + ':' + c];
  };
  Lembar.prototype._akhirBaris = function (row) {
    if (!row) return 0;
    for (var j = row.length - 1; j >= 0; j--) if (!selKosong(row[j])) return j + 1;
    return 0;
  };
  Lembar.prototype.getLastRow = function () {
    if (this._lr < 0) {
      var i = this._rows.length - 1;
      while (i >= 0 && this._akhirBaris(this._rows[i]) === 0) i--;
      this._lr = i + 1;
    }
    return this._lr;
  };
  Lembar.prototype.getLastColumn = function () {
    if (this._lc < 0) {
      var m = 0;
      for (var i = 0; i < this._rows.length; i++) { var r = this._rows[i]; if (r && r.length > m) { var a = this._akhirBaris(r); if (a > m) m = a; } }
      this._lc = m;
    }
    return this._lc;
  };
  Lembar.prototype.getMaxRows = function () { return Math.max(this.getLastRow(), 1000); };
  Lembar.prototype.getMaxColumns = function () { return Math.max(this.getLastColumn(), 26); };
  Lembar.prototype.getName = function () { return this._nama; };
  Lembar.prototype.getSheetName = Lembar.prototype.getName;
  Lembar.prototype.getSheetId = function () { var h = 0, s = this._nama; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  Lembar.prototype.getIndex = function () { return daftarNama.indexOf(this._nama) + 1; };
  Lembar.prototype.getParent = function () { return SS; };
  Lembar.prototype.isSheetHidden = function () { return false; };
  Lembar.prototype.getFrozenRows = function () { return 1; };
  Lembar.prototype.getFrozenColumns = function () { return 0; };
  Lembar.prototype.setName = function (baru) {
    baru = String(baru);
    if (baru === this._nama) return this.__proxy;
    if (daftarNama.indexOf(baru) >= 0) throw new Error('Sheet dengan nama "' + baru + '" sudah ada. Masukkan nama lain.');
    var i = daftarNama.indexOf(this._nama);
    delete lembarPeta[this._nama]; delete P.lembar[this._nama];
    daftarNama[i] = baru; this._nama = baru; lembarPeta[baru] = this.__asli;
    this._metaUbah = true; this._catat();
    return this.__proxy;
  };
  Lembar.prototype.getRange = function (a, b, c, d) {
    if (typeof a === 'string' && b === undefined) {
      var p = parseA1(a, this);
      var rg = new Rentang(this, p.r, p.c, p.nr, p.nc);
      rg._kolomPenuh = p.kolomPenuh;
      return rg.__proxy;
    }
    var r = Number(a), k = Number(b), nr = c === undefined ? 1 : Number(c), nc = d === undefined ? 1 : Number(d);
    if (!(r >= 1) || !(k >= 1) || Math.floor(r) !== r || Math.floor(k) !== k) throw new Error('Koordinat atau dimensi rentang tidak valid.');
    if (!(nr >= 1)) throw new Error('The number of rows in the range must be at least 1.');
    if (!(nc >= 1)) throw new Error('The number of columns in the range must be at least 1.');
    return new Rentang(this, r, k, nr, nc).__proxy;
  };
  Lembar.prototype.getRangeList = function (daftar) {
    var self = this, rs = (daftar || []).map(function (a) { return self.getRange(a); });
    var o = {
      getRanges: function () { return rs.slice(); },
      setValue: function (v) { rs.forEach(function (r) { r.setValue(v); }); return o; },
      clearContent: function () { rs.forEach(function (r) { r.clearContent(); }); return o; },
      setNumberFormat: function (f) { rs.forEach(function (r) { r.setNumberFormat(f); }); return o; }
    };
    return bungkus(o, 'RangeList');
  };
  Lembar.prototype.getDataRange = function () {
    return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1));
  };
  Lembar.prototype.appendRow = function (arr) {
    arr = salinArr(arr || []);
    var i = this.getLastRow();
    var row = this._barisTulis(i);
    row.length = 0;
    for (var j = 0; j < arr.length; j++) row[j] = enkode(arr[j], this._teks(i + 1, j + 1));
    this._lr = i + 1;
    if (this._lc >= 0) this._lc = Math.max(this._lc, this._akhirBaris(row));
    return this.__proxy;
  };
  Lembar.prototype._strukturUbah = function () {
    this._struk = true; this._kotor = {}; this._lr = -1; this._lc = -1; this._catat();
    // pastikan semua baris salinan milik sendiri
    this._rows = this._rows.map(function (r) { return r ? salinArr(r) : []; });
    for (var i = 0; i < this._rows.length; i++) this._kotor[i] = true;
  };
  Lembar.prototype.deleteRow = function (r) { return this.deleteRows(r, 1); };
  Lembar.prototype.deleteRows = function (r, n) {
    r = Number(r); n = Number(n === undefined ? 1 : n);
    if (!(r >= 1) || !(n >= 1)) throw new Error('Baris yang dihapus tidak valid.');
    this._strukturUbah();
    this._rows.splice(r - 1, n);
    this._lr = -1; this._lc = -1;
    return this.__proxy;
  };
  Lembar.prototype.insertRowsBefore = function (r, n) {
    this._strukturUbah();
    var tambah = []; for (var i = 0; i < (n || 1); i++) tambah.push([]);
    Array.prototype.splice.apply(this._rows, [r - 1, 0].concat(tambah));
    this._lr = -1; this._lc = -1;
    return this.__proxy;
  };
  Lembar.prototype.insertRowBefore = function (r) { return this.insertRowsBefore(r, 1); };
  Lembar.prototype.insertRowsAfter = function (r, n) { return this.insertRowsBefore(r + 1, n); };
  Lembar.prototype.insertRowAfter = function (r) { return this.insertRowsBefore(r + 1, 1); };
  Lembar.prototype.clear = function () { this._strukturUbah(); this._rows = []; this._lr = 0; this._lc = 0; return this.__proxy; };
  Lembar.prototype.clearContents = Lembar.prototype.clear;
  Lembar.prototype.copyTo = function (ss) {
    var nama = 'Copy of ' + this._nama, i = 2;
    while (daftarNama.indexOf(nama) >= 0) nama = 'Copy ' + (i++) + ' of ' + this._nama;
    var l = new Lembar(nama, { rows: this._rows.map(function (r) { return r ? salinArr(r) : []; }), meta: this._meta }, true);
    daftarNama.push(nama); lembarPeta[nama] = l; l._catat();
    return l.__proxy;
  };
  Lembar.prototype.sort = function (kolom, naik) {
    var lr = this.getLastRow(); if (lr < 3) return this.__proxy;
    this._strukturUbah();
    var kepala = this._rows[0], isi = this._rows.slice(1, lr), j = Number(kolom) - 1, f = naik === false ? -1 : 1;
    isi.sort(function (a, b) { var x = dekode(a[j]), y = dekode(b[j]); if (x instanceof Date) x = x.getTime(); if (y instanceof Date) y = y.getTime(); return (x > y ? 1 : x < y ? -1 : 0) * f; });
    this._rows = [kepala].concat(isi, this._rows.slice(lr));
    return this.__proxy;
  };

  // ------------------------------------------------------------------
  // RENTANG (Range)
  // ------------------------------------------------------------------
  function Rentang(sh, r, c, nr, nc) {
    this._sh = sh; this._r = r; this._c = c; this._nr = nr; this._nc = nc;
    this.__proxy = bungkus(this, 'Range');
  }
  Rentang.prototype.getRow = function () { return this._r; };
  Rentang.prototype.getRowIndex = Rentang.prototype.getRow;
  Rentang.prototype.getColumn = function () { return this._c; };
  Rentang.prototype.getNumRows = function () { return this._nr; };
  Rentang.prototype.getNumColumns = function () { return this._nc; };
  Rentang.prototype.getLastRow = function () { return this._r + this._nr - 1; };
  Rentang.prototype.getLastColumn = function () { return this._c + this._nc - 1; };
  Rentang.prototype.getSheet = function () { return this._sh.__proxy; };
  Rentang.prototype.getA1Notation = function () {
    var a = kolomKeHuruf(this._c) + this._r;
    return (this._nr === 1 && this._nc === 1) ? a : a + ':' + kolomKeHuruf(this._c + this._nc - 1) + (this._r + this._nr - 1);
  };
  Rentang.prototype._ambil = function (fn) {
    var out = new Array(this._nr), rows = this._sh._rows;
    for (var i = 0; i < this._nr; i++) {
      var row = rows[this._r - 1 + i], o = new Array(this._nc);
      for (var j = 0; j < this._nc; j++) o[j] = fn(row ? row[this._c - 1 + j] : '');
      out[i] = o;
    }
    return out;
  };
  Rentang.prototype.getValues = function () { return this._ambil(dekode); };
  Rentang.prototype.getDisplayValues = function () { return this._ambil(tampil); };
  Rentang.prototype.getValue = function () { var r = this._sh._rows[this._r - 1]; return dekode(r ? r[this._c - 1] : ''); };
  Rentang.prototype.getDisplayValue = function () { var r = this._sh._rows[this._r - 1]; return tampil(r ? r[this._c - 1] : ''); };
  Rentang.prototype.getFormulas = function () { return this._ambil(function () { return ''; }); };
  Rentang.prototype.getFormula = function () { return ''; };
  Rentang.prototype.getNumberFormats = function () { var sh = this._sh, r0 = this._r, c0 = this._c; var out = []; for (var i = 0; i < this._nr; i++) { var o = []; for (var j = 0; j < this._nc; j++) o.push(sh._teks(r0 + i, c0 + j) ? '@' : ''); out.push(o); } return out; };
  Rentang.prototype.getNumberFormat = function () { return this._sh._teks(this._r, this._c) ? '@' : ''; };
  Rentang.prototype.isBlank = function () { var v = this._ambil(function (c) { return c; }); return v.every(function (r) { return r.every(selKosong); }); };
  Rentang.prototype._tulis = function (fn) {
    var sh = this._sh, semuaIsi = true;
    for (var i = 0; i < this._nr; i++) {
      var ri = this._r - 1 + i, row = sh._barisTulis(ri);
      for (var j = 0; j < this._nc; j++) {
        var cj = this._c - 1 + j;
        var v = fn(i, j, ri + 1, cj + 1);
        while (row.length < cj) row.push('');
        row[cj] = v;
        if (selKosong(v)) semuaIsi = false;
      }
    }
    if (semuaIsi) {
      if (sh._lr >= 0) sh._lr = Math.max(sh._lr, this._r + this._nr - 1);
      if (sh._lc >= 0) sh._lc = Math.max(sh._lc, this._c + this._nc - 1);
    } else { sh._lr = -1; sh._lc = -1; }
    return this.__proxy;
  };
  Rentang.prototype.setValue = function (v) {
    var sh = this._sh;
    return this._tulis(function (i, j, r, c) { return enkode(v, sh._teks(r, c)); });
  };
  Rentang.prototype.setValues = function (vals) {
    if (!vals || vals.length !== this._nr) throw new Error('The number of rows in the data does not match the number of rows in the range. The data has ' + (vals ? vals.length : 0) + ' but the range has ' + this._nr + '.');
    for (var i = 0; i < vals.length; i++) {
      if (!vals[i] || vals[i].length !== this._nc) throw new Error('The number of columns in the data does not match the number of columns in the range. The data has ' + (vals[i] ? vals[i].length : 0) + ' but the range has ' + this._nc + '.');
    }
    var sh = this._sh;
    return this._tulis(function (i, j, r, c) { return enkode(vals[i][j], sh._teks(r, c)); });
  };
  Rentang.prototype.clearContent = function () {
    var lr = this._sh.getLastRow();
    if (this._r > lr) return this.__proxy;
    var nr = Math.min(this._nr, lr - this._r + 1);
    var asli = this._nr; this._nr = nr;
    this._tulis(function () { return ''; });
    this._nr = asli;
    return this.__proxy;
  };
  Rentang.prototype.clear = Rentang.prototype.clearContent;
  Rentang.prototype.clearContents = Rentang.prototype.clearContent;
  Rentang.prototype.setNumberFormat = function (f) {
    var teks = String(f) === '@', sh = this._sh;
    sh._metaUbah = true; sh._catat();
    if (this._kolomPenuh) {
      for (var c = this._c; c < this._c + this._nc; c++) {
        var ada = sh._meta.teks.indexOf(c);
        if (teks && ada < 0) sh._meta.teks.push(c);
        if (!teks && ada >= 0) sh._meta.teks.splice(ada, 1);
      }
      return this.__proxy;
    }
    for (var i = 0; i < this._nr; i++) for (var j = 0; j < this._nc; j++) {
      var k = (this._r + i) + ':' + (this._c + j);
      if (teks) sh._meta.selTeks[k] = 1; else delete sh._meta.selTeks[k];
    }
    return this.__proxy;
  };
  Rentang.prototype.setNumberFormats = function (arr) { if (arr && arr[0] && arr[0][0] !== undefined) this.setNumberFormat(arr[0][0]); return this.__proxy; };
  Rentang.prototype.offset = function (dr, dc, nr, nc) { return this._sh.getRange(this._r + dr, this._c + dc, nr || this._nr, nc || this._nc); };
  Rentang.prototype.getCell = function (r, c) { return this._sh.getRange(this._r + r - 1, this._c + c - 1); };

  // ------------------------------------------------------------------
  // SPREADSHEET
  // ------------------------------------------------------------------
  function bukaLembar(nama) {
    if (lembarPeta[nama]) return lembarPeta[nama];
    if (daftarNama.indexOf(nama) < 0) return null;
    var data = H.ambilLembar(nama);
    if (!data) throw errPerlu('lembar', nama);
    var l = new Lembar(nama, data, false);
    lembarPeta[nama] = l;
    return l;
  }
  SS = {
    getSheetByName: function (nama) { var l = bukaLembar(String(nama)); return l ? l.__proxy : null; },
    getSheets: function () { return daftarNama.map(function (n) { return bukaLembar(n).__proxy; }); },
    getSheetById: function (id) { var s = SS.getSheets(); for (var i = 0; i < s.length; i++) if (s[i].getSheetId() === id) return s[i]; return null; },
    getNumSheets: function () { return daftarNama.length; },
    insertSheet: function (nama, idx) {
      if (typeof nama === 'number') { idx = nama; nama = undefined; }
      if (nama === undefined || nama === null || nama === '') { var i = daftarNama.length + 1; while (daftarNama.indexOf('Sheet' + i) >= 0) i++; nama = 'Sheet' + i; }
      nama = String(nama);
      if (daftarNama.indexOf(nama) >= 0) throw new Error('A sheet with the name "' + nama + '" already exists. Please enter another name.');
      var l = new Lembar(nama, null, true);
      if (typeof idx === 'number' && idx >= 0 && idx <= daftarNama.length) daftarNama.splice(idx, 0, nama); else daftarNama.push(nama);
      lembarPeta[nama] = l; l._catat();
      return l.__proxy;
    },
    deleteSheet: function (sh) {
      var nama = sh.getName(), l = lembarPeta[nama];
      var i = daftarNama.indexOf(nama); if (i >= 0) daftarNama.splice(i, 1);
      delete lembarPeta[nama]; delete P.lembar[nama];
      if (l && l._asal) P.hapusLembar.push(l._asal);
      tandaiTulis();
    },
    getId: function () { return 'neon-dasbor'; },
    getName: function () { return 'Dasbor Imam'; },
    getUrl: function () { return H.baseUrl; },
    getSpreadsheetTimeZone: function () { return TZ; },
    getSpreadsheetLocale: function () { return 'id_ID'; },
    toast: function () {},
    getActiveSheet: function () { return SS.getSheets()[0]; },
    getRange: function (a1) { var p = String(a1).split('!'); return SS.getSheetByName(p[0].replace(/^'|'$/g, '')).getRange(p[1]); }
  };
  G.__daftarNamaLembar = function () { return daftarNama; };

  // ------------------------------------------------------------------
  // SPREADSHEET SUMBER (aplikasi lain, hanya dibaca) — openById('sumber:jamaah') dst.
  // ------------------------------------------------------------------
  var sumberPeta = {};
  function bukaSumber(kode) {
    if (sumberPeta[kode]) return sumberPeta[kode];
    var peta = {};
    var ss = {
      getSheetByName: function (nama) {
        nama = String(nama);
        if (peta[nama]) return peta[nama].__proxy;
        var d = H.ambilSumber(kode, nama);
        if (d === undefined) throw errPerlu('sumber', kode + '\u0001' + nama);
        if (!d) return null;
        var l = new Lembar(nama, d, false);
        l._bacaSaja = true;
        peta[nama] = l;
        return l.__proxy;
      },
      getId: function () { return 'sumber:' + kode; },
      getName: function () { return H.judulSumber(kode); },
      getSpreadsheetTimeZone: function () { return TZ; },
      getUrl: function () { return ''; }
    };
    return (sumberPeta[kode] = bungkus(ss, 'Spreadsheet'));
  }
  G.__infoSumber = function (kode) {
    var i = H.infoSumber(kode);
    if (i === undefined) throw errPerlu('sumber', kode + '\u0001');
    return i;
  };

  G.SpreadsheetApp = {
    getActiveSpreadsheet: function () { return SS; },
    getActive: function () { return SS; },
    openById: function (id) { id = String(id || ''); return id.indexOf('sumber:') === 0 ? bukaSumber(id.slice(7)) : SS; },
    openByUrl: function () { return SS; },
    flush: function () {},
    getUi: function () { throw new Error('Menu Spreadsheet tidak tersedia di versi Vercel.'); },
    newDataValidation: function () { var b = bungkus({ build: function () { return {}; } }, 'DataValidationBuilder'); return new Proxy({}, { get: function (t, k) { return k === 'build' ? function () { return {}; } : function () { return this; }; } }); },
    BorderStyle: {}, WrapStrategy: {}
  };

  // ------------------------------------------------------------------
  // PROPERTIES
  // ------------------------------------------------------------------
  var props = H.props(); // salinan objek
  var Properti = {
    getProperty: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null; },
    setProperty: function (k, v) { k = String(k); v = String(v); props[k] = v; P.props[k] = v; delete P.propsHapus[k]; tandaiTulis(); return Properti; },
    deleteProperty: function (k) { k = String(k); if (Object.prototype.hasOwnProperty.call(props, k)) { delete props[k]; delete P.props[k]; P.propsHapus[k] = 1; tandaiTulis(); } return Properti; },
    getProperties: function () { var o = {}; for (var k in props) o[k] = props[k]; return o; },
    getKeys: function () { return Object.keys(props); },
    setProperties: function (obj, hapusLain) {
      if (hapusLain) Object.keys(props).forEach(function (k) { if (!(k in obj)) Properti.deleteProperty(k); });
      Object.keys(obj || {}).forEach(function (k) { Properti.setProperty(k, obj[k]); });
      return Properti;
    },
    deleteAllProperties: function () { Object.keys(props).forEach(function (k) { Properti.deleteProperty(k); }); return Properti; }
  };
  G.PropertiesService = { getScriptProperties: function () { return Properti; }, getDocumentProperties: function () { return Properti; }, getUserProperties: function () { return Properti; } };

  // ------------------------------------------------------------------
  // CACHE
  // ------------------------------------------------------------------
  var cacheLokal = {};
  var Cache = {
    get: function (k) {
      k = String(k);
      if (Object.prototype.hasOwnProperty.call(cacheLokal, k)) return cacheLokal[k];
      var v = H.ambilCache(k);
      if (v === undefined) throw errPerlu('cache', k);
      return v;
    },
    getAll: function (keys) { var o = {}; (keys || []).forEach(function (k) { var v = Cache.get(k); if (v !== null) o[k] = v; }); return o; },
    put: function (k, v, detik) {
      k = String(k); v = String(v);
      detik = Math.min(Math.max(Number(detik) || 600, 1), 21600);
      cacheLokal[k] = v; P.cache[k] = { v: v, s: detik }; delete P.cacheHapus[k]; tandaiTulis();
    },
    putAll: function (obj, detik) { Object.keys(obj || {}).forEach(function (k) { Cache.put(k, obj[k], detik); }); },
    remove: function (k) { k = String(k); cacheLokal[k] = null; delete P.cache[k]; P.cacheHapus[k] = 1; tandaiTulis(); },
    removeAll: function (keys) { (keys || []).forEach(Cache.remove); }
  };
  G.CacheService = { getScriptCache: function () { return Cache; }, getDocumentCache: function () { return Cache; }, getUserCache: function () { return Cache; } };

  // ------------------------------------------------------------------
  // LOCK — semua penulisan sudah dijalankan berurutan (satu per satu) di database,
  // jadi kunci di sini cukup "pura-pura".
  // ------------------------------------------------------------------
  var Kunci = { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {}, hasLock: function () { return true; } };
  G.LockService = { getScriptLock: function () { return Kunci; }, getDocumentLock: function () { return Kunci; }, getUserLock: function () { return Kunci; } };

  // ------------------------------------------------------------------
  // UTILITIES
  // ------------------------------------------------------------------
  function keBytes(x) {
    if (typeof x === 'string') return salinArr(H.teksKeBytes(x));
    if (x && typeof x.getBytes === 'function') return x.getBytes();
    return salinArr(x || []);
  }
  function Blob(bytes, tipe, nama) { this._b = bytes; this._t = tipe || null; this._n = nama || null; }
  Blob.prototype.getBytes = function () { return salinArr(this._b); };
  Blob.prototype.getDataAsString = function () { return H.bytesKeTeks(this._b); };
  Blob.prototype.getContentType = function () { return this._t; };
  Blob.prototype.setContentType = function (t) { this._t = t; return this; };
  Blob.prototype.getName = function () { return this._n; };
  Blob.prototype.setName = function (n) { this._n = n; return this; };
  Blob.prototype.copyBlob = function () { return new Blob(salinArr(this._b), this._t, this._n); };
  Blob.prototype.getBlob = function () { return this; };
  Blob.prototype.isGoogleType = function () { return false; };
  Blob.prototype.getAs = function (t) {
    if (t === this._t) return this.copyBlob();
    throw new Error('Konversi berkas ke ' + t + ' tidak tersedia di versi Vercel.');
  };
  G.Utilities = {
    Charset: { UTF_8: 'UTF-8', US_ASCII: 'US-ASCII' },
    DigestAlgorithm: { MD2: 'md2', MD5: 'md5', SHA_1: 'sha1', SHA_256: 'sha256', SHA_384: 'sha384', SHA_512: 'sha512' },
    MacAlgorithm: { HMAC_MD5: 'md5', HMAC_SHA_1: 'sha1', HMAC_SHA_256: 'sha256', HMAC_SHA_384: 'sha384', HMAC_SHA_512: 'sha512' },
    formatDate: function (d, tz, pola) { return formatTanggal(d, tz, pola); },
    formatString: function (f) { var a = salinArr(arguments).slice(1), i = 0; return String(f).replace(/%[sdif]/g, function () { return String(a[i++]); }); },
    parseDate: function (s) { var d = new Date(s); if (isNaN(d.getTime())) throw new Error('Tanggal tidak bisa dibaca: ' + s); return d; },
    getUuid: function () { return H.uuid(); },
    sleep: function () {},
    computeDigest: function (alg, nilai) { return salinArr(H.digest(alg, keBytes(nilai))); },
    computeHmacSha256Signature: function (nilai, kunci) {
      if (kunci === '' || kunci === null || kunci === undefined) throw new Error('KUNCI_PORTAL belum diatur di Environment Variables Vercel.');
      return salinArr(H.hmac('sha256', keBytes(nilai), keBytes(kunci)));
    },
    computeHmacSignature: function (alg, nilai, kunci) { return salinArr(H.hmac(alg, keBytes(nilai), keBytes(kunci))); },
    base64Encode: function (x) { return H.b64(keBytes(x), false); },
    base64EncodeWebSafe: function (x) { return H.b64(keBytes(x), true); },
    base64Decode: function (s) { return salinArr(H.b64d(String(s))); },
    base64DecodeWebSafe: function (s) { return salinArr(H.b64d(String(s))); },
    newBlob: function (data, tipe, nama) { return new Blob(keBytes(data), tipe, nama); },
    jsonStringify: function (o) { return JSON.stringify(o); },
    jsonParse: function (s) { return JSON.parse(s); }
  };

  G.Session = {
    getScriptTimeZone: function () { return TZ; },
    getTimeZone: function () { return TZ; },
    getActiveUser: function () { return { getEmail: function () { return ''; }, getUsername: function () { return ''; } }; },
    getEffectiveUser: function () { return { getEmail: function () { return ''; }, getUsername: function () { return ''; } }; },
    getTemporaryActiveUserKey: function () { return ''; },
    getActiveUserLocale: function () { return 'id'; }
  };
  G.Logger = { log: function () { H.log(salinArr(arguments).map(String).join(' ')); return G.Logger; } };
  G.console = { log: G.Logger.log, info: G.Logger.log, warn: G.Logger.log, error: G.Logger.log };

  // ------------------------------------------------------------------
  // HTML & CONTENT
  // ------------------------------------------------------------------
  function HtmlOutput(isi) { this._isi = String(isi || ''); this._judul = ''; this._meta = []; }
  HtmlOutput.prototype.setTitle = function (t) { this._judul = String(t); return this; };
  HtmlOutput.prototype.getTitle = function () { return this._judul; };
  HtmlOutput.prototype.addMetaTag = function (n, c) { this._meta.push([String(n), String(c)]); return this; };
  HtmlOutput.prototype.getContent = function () { return H.siapkanHtml(this._isi); };
  HtmlOutput.prototype.setContent = function (s) { this._isi = String(s); return this; };
  HtmlOutput.prototype.append = function (s) { this._isi += String(s); return this; };
  HtmlOutput.prototype.appendUntrusted = HtmlOutput.prototype.append;
  ['setXFrameOptionsMode', 'setSandboxMode', 'setFaviconUrl', 'setWidth', 'setHeight'].forEach(function (m) { HtmlOutput.prototype[m] = function () { return this; }; });
  HtmlOutput.prototype.__jenis = 'html';
  G.HtmlService = {
    createHtmlOutputFromFile: function (nama) { return new HtmlOutput(H.html(String(nama))); },
    createHtmlOutput: function (isi) { return new HtmlOutput(isi && isi.getDataAsString ? isi.getDataAsString() : isi); },
    createTemplateFromFile: function () { throw new Error('createTemplateFromFile belum didukung di versi Vercel.'); },
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
    SandboxMode: { IFRAME: 'IFRAME', NATIVE: 'NATIVE', EMULATED: 'EMULATED' }
  };
  function TextOutput(isi) { this._isi = String(isi || ''); this._tipe = 'text/plain'; }
  TextOutput.prototype.setMimeType = function (t) { this._tipe = t; return this; };
  TextOutput.prototype.getMimeType = function () { return this._tipe; };
  TextOutput.prototype.getContent = function () { return this._isi; };
  TextOutput.prototype.setContent = function (s) { this._isi = String(s); return this; };
  TextOutput.prototype.append = function (s) { this._isi += String(s); return this; };
  TextOutput.prototype.downloadAsFile = function () { return this; };
  TextOutput.prototype.__jenis = 'teks';
  G.ContentService = {
    createTextOutput: function (s) { return new TextOutput(s); },
    MimeType: { JSON: 'application/json', TEXT: 'text/plain', JAVASCRIPT: 'application/javascript', CSV: 'text/csv', XML: 'application/xml', ICAL: 'text/calendar', RSS: 'application/rss+xml', ATOM: 'application/atom+xml', VCARD: 'text/vcard' }
  };

  // ------------------------------------------------------------------
  // SCRIPTAPP (pemicu disimpan di properti __PEMICU__, dijalankan Vercel Cron)
  // ------------------------------------------------------------------
  function pemicuBaca() { try { return JSON.parse(Properti.getProperty('__PEMICU__') || '[]'); } catch (e) { return []; } }
  function pemicuObj(p) { return { getHandlerFunction: function () { return p.f; }, getUniqueId: function () { return p.id; }, getEventType: function () { return 'CLOCK'; }, getTriggerSource: function () { return 'CLOCK'; }, __id: p.id }; }
  G.ScriptApp = {
    getService: function () { return { getUrl: function () { return H.baseUrl + '/exec'; }, isEnabled: function () { return true; } }; },
    getScriptId: function () { return 'dasbor-imam'; },
    getOAuthToken: function () { return ''; },
    getProjectTriggers: function () { return pemicuBaca().map(pemicuObj); },
    deleteTrigger: function (t) { var id = t && t.__id; Properti.setProperty('__PEMICU__', JSON.stringify(pemicuBaca().filter(function (p) { return p.id !== id; }))); },
    newTrigger: function (fn) {
      var p = { f: String(fn), id: H.uuid() };
      var b = new Proxy({}, { get: function (t, k) {
        if (k === 'create') return function () { var a = pemicuBaca(); a.push(p); Properti.setProperty('__PEMICU__', JSON.stringify(a)); return pemicuObj(p); };
        if (k === 'atHour') return function (h) { p.jam = h; return b; };
        return function () { return b; };
      } });
      return b;
    },
    AuthMode: { FULL: 'FULL', LIMITED: 'LIMITED', NONE: 'NONE' },
    getAuthorizationInfo: function () { return { getAuthorizationStatus: function () { return 'NOT_REQUIRED'; } }; },
    AuthorizationStatus: { REQUIRED: 'REQUIRED', NOT_REQUIRED: 'NOT_REQUIRED' }
  };

  // ------------------------------------------------------------------
  // DRIVE (berkas disimpan di tabel "berkas" di database)
  // ------------------------------------------------------------------
  function Berkas(id, nama, tipe, folder) { this._id = id; this._n = nama; this._t = tipe; this._f = folder; }
  Berkas.prototype.getId = function () { return this._id; };
  Berkas.prototype.getName = function () { return this._n; };
  Berkas.prototype.getUrl = function () { return H.baseUrl + '/berkas/' + this._id; };
  Berkas.prototype.getDownloadUrl = function () { return H.baseUrl + '/berkas/' + this._id + '?unduh=1'; };
  Berkas.prototype.getMimeType = function () { return this._t; };
  Berkas.prototype.setSharing = function () { return this; };
  Berkas.prototype.setTrashed = function () { return this; };
  Berkas.prototype.setName = function (n) { this._n = n; return this; };
  function iter(a) { var i = 0; return { hasNext: function () { return i < a.length; }, next: function () { return a[i++]; } }; }
  function Folder(nama) { this._nama = nama; }
  Folder.prototype.getName = function () { return this._nama; };
  Folder.prototype.getId = function () { return 'folder:' + this._nama; };
  Folder.prototype.createFile = function (blob, isi, tipe) {
    if (typeof blob === 'string') blob = G.Utilities.newBlob(isi || '', tipe || 'text/plain', blob);
    var id = H.uuid().replace(/-/g, '');
    P.berkas.push({ id: id, nama: blob.getName() || 'berkas', tipe: blob.getContentType() || 'application/octet-stream', folder: this._nama, b64: H.b64(blob.getBytes(), false), ganti: false });
    tandaiTulis();
    return new Berkas(id, blob.getName(), blob.getContentType(), this._nama);
  };
  Folder.prototype.getFilesByName = function () { return iter([]); };
  Folder.prototype.getFiles = function () { return iter([]); };
  Folder.prototype.setSharing = function () { return this; };
  G.DriveApp = {
    Access: { ANYONE: 'ANYONE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', DOMAIN: 'DOMAIN', PRIVATE: 'PRIVATE' },
    Permission: { VIEW: 'VIEW', EDIT: 'EDIT', COMMENT: 'COMMENT' },
    getFoldersByName: function (n) { return iter([new Folder(String(n))]); },
    createFolder: function (n) { return new Folder(String(n)); },
    getRootFolder: function () { return new Folder('Root'); },
    getFileById: function () { throw new Error('Membaca berkas Google Drive tidak tersedia di versi Vercel.'); },
    createFile: function (blob, isi, tipe) { return new Folder('Root').createFile(blob, isi, tipe); }
  };
  G.__simpanBerkas = function (folder, nama, tipe, b64, ganti) {
    var id = H.uuid().replace(/-/g, '');
    P.berkas.push({ id: id, nama: String(nama), tipe: String(tipe), folder: String(folder), b64: b64, ganti: !!ganti });
    tandaiTulis();
    return id;
  };
  G.UrlFetchApp = { fetch: function () { throw new Error('UrlFetchApp tidak tersedia di versi Vercel.'); }, fetchAll: function () { throw new Error('UrlFetchApp tidak tersedia di versi Vercel.'); } };
  G.MailApp = G.GmailApp = { sendEmail: function () { throw new Error('Kirim email tidak tersedia di versi Vercel.'); } };
  G.__ENV__ = H.env;
  G.__BASE_URL__ = H.baseUrl;

  // Ubah keluaran fungsi (HtmlOutput / TextOutput / data biasa) menjadi JSON untuk host.
  G.__keluaran = function (x) {
    if (x && x.__jenis === 'html') return JSON.stringify({ k: 'html', isi: x._isi, judul: x._judul, meta: x._meta });
    if (x && x.__jenis === 'teks') return JSON.stringify({ k: 'teks', isi: x._isi, tipe: x._tipe });
    var s = JSON.stringify({ k: 'data', v: x === undefined ? null : x });
    return s;
  };
  // Ringkas perubahan untuk host (dalam bentuk JSON).
  G.__ringkasPerubahan = function () {
    var out = { ada: P.ada, lembar: [], hapusLembar: P.hapusLembar, urutan: daftarNama.slice(), props: P.props, propsHapus: Object.keys(P.propsHapus), cache: P.cache, cacheHapus: Object.keys(P.cacheHapus), berkas: P.berkas };
    Object.keys(P.lembar).forEach(function (nama) {
      var l = P.lembar[nama];
      if (lembarPeta[nama] !== l) return; // sudah dihapus
      var o = { nama: nama, asal: l._asal, baru: l._baru, struk: l._struk, meta: l._meta };
      function rapikan(r) { r = r || []; var n = r.length; while (n > 0 && selKosong(r[n - 1])) n--; return r.slice(0, n); }
      if (l._struk || l._baru) {
        var n = l._rows.length; while (n > 0 && (!l._rows[n - 1] || l._akhirBaris(l._rows[n - 1]) === 0)) n--;
        o.semua = l._rows.slice(0, n).map(rapikan);
      } else {
        o.baris = Object.keys(l._kotor).map(function (i) { return [Number(i) + 1, rapikan(l._rows[i])]; });
      }
      out.lembar.push(o);
    });
    return JSON.stringify(out);
  };
})(this);
