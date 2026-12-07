/**
 * =====================================================================
 *  SSO PORTAL DESA CANDI BADUT  (file ini SAMA PERSIS di 4 proyek:
 *  Portal, Aplikasi Jamaah, Aplikasi Musyawarah, Aplikasi Keuangan)
 *
 *  Portal membuat "tiket masuk" bertanda tangan (HMAC-SHA256) yang berlaku
 *  2 menit dan hanya bisa dipakai SEKALI. Aplikasi memeriksa tanda tangan
 *  dengan KUNCI yang sama, lalu langsung masuk sesuai peran.
 *
 *  PENTING: KUNCI di bawah harus SAMA di keempat proyek dan jangan dibagikan.
 * =====================================================================
 */
var KUNCI_PORTAL_ = __ENV__.KUNCI_PORTAL || ''; // Diambil dari Environment Variable KUNCI_PORTAL di Vercel (jangan ditulis di sini).
var SSO_BERLAKU_MS_ = 2 * 60 * 1000;

function _ssoB64_(bytesOrText) { return Utilities.base64EncodeWebSafe(bytesOrText).replace(/=+$/, ''); }
function _ssoTtd_(teks) { return _ssoB64_(Utilities.computeHmacSha256Signature(teks, KUNCI_PORTAL_, Utilities.Charset.UTF_8)); }

/** Dipakai Portal: membuat tiket untuk satu aplikasi. */
function _ssoBuat_(app, data) {
  var isi = JSON.stringify({ a: app, u: data.u, n: data.n || '', r: data.r || '', x: data.x || '', exp: Date.now() + SSO_BERLAKU_MS_, k: Utilities.getUuid() });
  var badan = _ssoB64_(Utilities.newBlob(isi, 'text/plain').getBytes());
  return badan + '.' + _ssoTtd_(badan);
}

/** Dipakai aplikasi: memeriksa tiket. Mengembalikan {u, n, r, x} atau melempar error. */
function _ssoPeriksa_(tiket, app) {
  tiket = String(tiket || '').trim();
  var p = tiket.split('.');
  if (p.length !== 2 || !p[0] || !p[1]) throw new Error('Tiket masuk tidak valid.');
  if (_ssoTtd_(p[0]) !== p[1]) throw new Error('Tiket masuk tidak sah. Buka lagi dari Portal.');
  var d;
  try {
    var pad = p[0] + '===='.slice(0, (4 - p[0].length % 4) % 4);
    d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad)).getDataAsString('UTF-8'));
  } catch (e) { throw new Error('Tiket masuk rusak.'); }
  if (d.a !== app) throw new Error('Tiket ini bukan untuk aplikasi ini.');
  if (!d.exp || d.exp < Date.now()) throw new Error('Tiket masuk sudah kedaluwarsa. Buka lagi dari Portal.');
  var cache = CacheService.getScriptCache(), kunci = 'ssoPakai_' + d.k;
  if (cache.get(kunci)) throw new Error('Tiket masuk sudah dipakai. Buka lagi dari Portal.');
  cache.put(kunci, '1', 600);
  return d;
}
