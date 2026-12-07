# Dasbor Imam Desa Candi Badut — versi Vercel + Neon (PostgreSQL)

Kode Apps Script lama (folder `gas/` dan `html/`) dijalankan apa adanya di Vercel.
Layanan Google (SpreadsheetApp, PropertiesService, CacheService, Utilities, HtmlService) digantikan oleh
`lib/emulator.js`. Dasbor hanya **membaca** data dari database aplikasi lain.

**Cara pasang: baca [PANDUAN.md](PANDUAN.md).**

## Struktur

| Folder / berkas | Isi |
|---|---|
| `gas/Code.gs` | Kode dasbor asli (tidak diubah) |
| `gas/SSO_Portal.gs` | Pemeriksa tiket masuk dari Portal (kunci dari env `KUNCI_PORTAL`) |
| `gas/zz_vercel.gs` | Penyesuaian: sumber data dari database, menu Pengaturan, masuk lewat Portal (`?sso=`) |
| `html/index.html` | Halaman dasbor (hanya label kolom sumber data yang diubah) |
| `lib/sumber.js` | Pembaca database Jamaah / Musyawarah / KU (transaksi `READ ONLY`, cache di memori, cek perubahan tiap 30 dtk) |
| `lib/` lainnya | Mesin & emulator (sama dengan Aplikasi Jamaah/Portal), `openById('sumber:…')` untuk data aplikasi lain |
| `api/exec.js`, `api/rpc.js` | Alamat utama `/` dan pengganti `google.script.run` |
| `api/impor.js` | Menerima akun dari Apps Script lama (aktif hanya bila `IMPOR_KUNCI` diisi) |
| `alat/` | Ekspor akun, pengalihan alamat lama, jembatan Google Sheets (cadangan), server & uji lokal |

## Sumber data

| Sumber | Env | Sheet yang dibaca |
|---|---|---|
| Aplikasi Jamaah | `JAMAAH_DATABASE_URL` | Presensi, JenisAcara, Acuan Kepengurusan, Susunan Pengurus, JadwalAcara, Jamaah, Petugas |
| Aplikasi Musyawarah | `MUSYAWARAH_DATABASE_URL` | Identitas, Peserta, Presensi, DataUsulan, Laporan |
| KU Desa | `KU_DATABASE_URL` | Pos, BuktiSetor, Transaksi, Target |

Susunan database dikenali otomatis:
1. **lembar** — tabel `lembar` + `baris` (pola aplikasi desa versi Vercel).
2. **tabel biasa** — nama tabel/kolom dicocokkan dengan nama sheet/judul kolom tanpa peduli huruf besar, spasi,
   garis bawah, dan teks dalam kurung (`BuktiSetor` = `bukti_setor`, `Tanggal Setor` = `tanggal_setor`,
   `Mulai (yyyy-mm)` = `mulai`).
3. **jembatan** — bila `<SUMBER>_JEMBATAN_URL` + `JEMBATAN_KUNCI` diisi (dan `<SUMBER>_DATABASE_URL` kosong),
   data dibaca dari Google Sheets lewat `alat/Jembatan_Sheets.gs`.

Status tiap sumber tampil di menu Pengaturan dasbor (admin).

## Data milik dasbor (`DATABASE_URL`)

Akun (`AKUN`, JSON seperti Script Properties lama) dan `KOTA` di tabel `properti`; sesi login di `cache_kv`.
Lihat akun: `SELECT * FROM v_akun;`

Masuk lewat Portal: tiket `a = "imam"`, `r = "admin" | "lihat"`. Sesi disimpan sebagai `sso|{u,n,p}`;
akun Portal tidak perlu dibuat di dasbor.

## Environment Variables

| Nama | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ya | Neon proyek `dasbor-imam` (pooled) |
| `JAMAAH_DATABASE_URL` | ya | Database Aplikasi Jamaah (boleh akun baca-saja) |
| `MUSYAWARAH_DATABASE_URL` | ya | Database Aplikasi Musyawarah |
| `KU_DATABASE_URL` | ya* | Database KU Desa (*atau `KU_JEMBATAN_URL` + `JEMBATAN_KUNCI`) |
| `KUNCI_PORTAL` | ya | Sama dengan Portal |
| `IMPOR_KUNCI` | sementara | Menyalakan `/api/impor`; hapus setelah impor |
| `SUMBER_SEGAR_DETIK` | tidak | Jeda cek perubahan data sumber (bawaan 30) |
| `ZONA_WAKTU` | tidak | Bawaan `Asia/Jakarta` |

## Coba di komputer sendiri

```bash
npm install
DATABASE_URL=postgres://user:pass@localhost:5432/dasbor \
JAMAAH_DATABASE_URL=... MUSYAWARAH_DATABASE_URL=... KU_DATABASE_URL=... \
KUNCI_PORTAL=uji IMPOR_KUNCI=impor-uji-1234567 npm run dev
# terminal lain (MENGOSONGKAN database dasbor uji; sumber hanya dibaca):
KUNCI_PORTAL=uji IMPOR_KUNCI=impor-uji-1234567 npm run uji
```
