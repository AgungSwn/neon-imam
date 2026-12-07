# Panduan Pindah Dasbor Imam ke Neon + Vercel (Gratis)

Panduan ini untuk orang awam. Ikuti berurutan. Perkiraan waktu: 30–45 menit.

**Hasil akhirnya:**

- Dasbor Imam berjalan di **Vercel** (gratis), alamatnya seperti `https://dasbor-imam.vercel.app`.
- Dasbor **tidak lagi membaca Google Sheets**. Laporan diambil langsung dari database Neon
  **Aplikasi Jamaah**, **Aplikasi Musyawarah**, dan **KU Desa**. Jadi angka di dasbor selalu sama dengan aplikasinya.
- Dasbor **hanya membaca**. Setiap pembacaan dikunci "baca saja" oleh database, jadi dasbor tidak mungkin mengubah data aplikasi lain.
- Akun dasbor (admin & pembaca) pindah ke database kecil milik dasbor sendiri. **Username dan password tetap sama.**
- Bisa dibuka dari **Portal** (tanpa login lagi), dan bisa dipasang sebagai aplikasi di HP.
- Tampilan dan isi laporan **sama persis** dengan dasbor lama.

> Yang perlu disiapkan: akun Neon, GitHub, dan Vercel (sudah ada), dan berkas `dasbor-imam-vercel.zip`.

---

## Langkah 1. Buat database kecil untuk dasbor di Neon

Database ini hanya untuk akun & sesi login dasbor (sangat kecil).

1. Buka **https://console.neon.tech** dan masuk.
2. Klik **New Project**.
   - **Project name:** `dasbor-imam`
   - **Region:** **AWS Asia Pacific (Singapore)**
   - Klik **Create project**.
3. Klik **Connect** (kanan atas). Pastikan **Connection pooling** menyala.
4. Salin alamat koneksi (`postgresql://neondb_owner:xxxx@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`).
   Simpan sementara di Notepad dengan judul **DASBOR**. **Rahasia, jangan dibagikan.**

## Langkah 2. Kumpulkan alamat database ketiga aplikasi

Alamat ini sudah ada di Vercel, tinggal disalin.

1. **Jamaah:** Vercel → proyek **aplikasi-jamaah** → **Settings → Environment Variables** → klik ikon mata di
   `DATABASE_URL` → salin. Simpan di Notepad dengan judul **JAMAAH**.
2. **Musyawarah:** sama, di proyek **aplikasi-musyawarah** → `DATABASE_URL`. Simpan dengan judul **MUSYAWARAH**.
3. **KU Desa:** buka proyek Vercel aplikasi KU (mis. **app-ku-desa**) → **Settings → Environment Variables** →
   ikon mata di `DATABASE_URL` → salin. Simpan dengan judul **KU**.
   Database KU (tabel `transaksi`, `pos`, `bukti_setor`, `target`) dikenali otomatis oleh dasbor.
   Tidak apa-apa bila alamatnya kebetulan sama dengan alamat Jamaah.
4. Ambil juga `KUNCI_PORTAL` dari proyek **portal-desa** (ikon mata → salin). Simpan dengan judul **KUNCI_PORTAL**.

> **Lebih aman (boleh dilewati):** buat akun database khusus "baca saja" untuk dasbor. Caranya di **Lampiran A**.

## Langkah 3. Taruh kode di GitHub

1. Di **https://github.com**, klik **+ → New repository**.
   - **Repository name:** `dasbor-imam`
   - Pilih **Private**, lalu **Create repository**.
2. Ekstrak (unzip) `dasbor-imam-vercel.zip` di komputer.
3. Di halaman repository baru, klik **uploading an existing file**.
4. Pilih **semua isi** folder hasil ekstrak (folder `api`, `lib`, `gas`, `html`, `sql`, `alat`, `public`,
   dan berkas `package.json`, `package-lock.json`, `vercel.json`, `PANDUAN.md`, `README.md`, `.gitignore`),
   seret ke halaman GitHub, lalu klik **Commit changes**.

> `package.json` dan `vercel.json` harus langsung di halaman utama repository, bukan di dalam folder lain.

## Langkah 4. Pasang di Vercel

1. Buka **https://vercel.com** → **Add New… → Project**.
2. Klik **Import** di sebelah `dasbor-imam`. Bila tidak muncul, klik **Adjust GitHub App Permissions** dan izinkan repository itu.
3. **Framework Preset:** **Other**.
4. Buka **Environment Variables** dan tambahkan baris berikut (Name lalu Value):

| Name | Value |
|---|---|
| `DATABASE_URL` | alamat **DASBOR** (Langkah 1) |
| `JAMAAH_DATABASE_URL` | alamat **JAMAAH** |
| `MUSYAWARAH_DATABASE_URL` | alamat **MUSYAWARAH** |
| `KU_DATABASE_URL` | alamat **KU** (lewati bila belum ada) |
| `KUNCI_PORTAL` | **KUNCI_PORTAL** |
| `IMPOR_KUNCI` | ketik kata acak min. 16 karakter, mis. `impor-dasbor-7Kp2xQ9w` |

   > **Hati-hati saat menempel.** Setelah menempel alamat yang panjang, tekan **End** dan pastikan tidak ada spasi
   > di ujung. `IMPOR_KUNCI` sebaiknya **diketik**, jangan ditempel.
   > Jangan tertukar: `DATABASE_URL` harus alamat proyek **dasbor-imam**, bukan Jamaah.

5. Klik **Deploy**, tunggu sekitar 1 menit.
6. **Continue to Dashboard**. Alamat dasbor tertulis di **Domains**, mis. `https://dasbor-imam.vercel.app`.
7. Buka alamat itu. Bila muncul layar login dasbor, aplikasi sudah jalan. Lanjut ke Langkah 5.

## Langkah 5. Pindahkan akun dasbor dari Apps Script

1. Buka proyek Apps Script **Dasbor Imam** yang lama (di **https://script.google.com**).
2. Di kiri, klik **+** di samping **File → Skrip**. Beri nama `Ekspor_ke_Neon`.
3. Hapus isi bawaannya, tempel seluruh isi berkas `alat/Ekspor_ke_Neon.gs`.
4. Ubah dua baris di atas:
   - `NEON_ALAMAT` = alamat **Vercel dasbor**, mis. `'https://dasbor-imam.vercel.app'` (**bukan** alamat database).
   - `NEON_KUNCI` = isi `IMPOR_KUNCI` dari Langkah 4.
5. Klik **Simpan**, pilih fungsi **eksporKeNeon**, klik **Jalankan**. Bila diminta izin: **Tinjau izin → pilih akun →
   Lanjutan → Buka (tidak aman) → Izinkan**.
6. Tunggu log **SELESAI. Terkirim: … akun**.

Aman dijalankan ulang. Data Jamaah/Musyawarah/KU **tidak** dikirim (dasbor membacanya langsung).

## Langkah 6. Coba dasbor baru

1. Buka alamat dasbor Vercel, login dengan username dan password **yang biasa**.
2. Pilih bulan. Keempat bagian (Keuangan, Kegiatan, Musyawarah, Pengurus) harus terisi.
3. Buka ikon **pengaturan** → **Sumber data & kota**. Baris status harus seperti:
   `Jamaah: OK · KU Desa: OK · Musyawarah: OK`
   - `belum diatur` → Environment Variable-nya belum diisi.
   - `GAGAL — …password…` → alamat database salah salin. Salin ulang, lalu **Redeploy**.
   - `KU Desa: OK (tabel biasa), tidak ditemukan: …` → database KU memakai susunan lain.
     **Foto layar baris status ini dan kirim ke Claude**, nanti disesuaikan.
4. Bandingkan beberapa angka dengan dasbor lama. Harus sama.

## Langkah 7. Matikan fitur impor

1. Vercel → proyek **dasbor-imam** → **Settings → Environment Variables** → hapus `IMPOR_KUNCI`.
2. **Deployments** → titik tiga di deployment teratas → **Redeploy**.

## Langkah 8. Tampilkan Dasbor Imam di Portal (dianjurkan)

Supaya Imam/pengurus cukup login sekali di Portal lalu klik kartu **Dasbor Imam**.

1. Buka repository GitHub **portal-desa**.
2. Masuk folder `gas`, klik `Code.gs` → ikon pensil → hapus semua → tempel isi `tambahan-portal/gas/Code.gs` → **Commit changes**.
3. Masuk folder `html`, klik `Index.html` → ikon pensil → hapus semua → tempel isi `tambahan-portal/html/Index.html` → **Commit changes**.
4. Tunggu Vercel selesai memasang ulang Portal (± 1 menit).
5. Buka Portal sebagai admin → **Alamat Aplikasi** → isi **Alamat Dasbor Imam** dengan alamat Vercel dasbor → **Simpan**.
6. Di **Kelola Akun**, klik **Ubah** pada akun yang boleh melihat dasbor, pilih **Dasbor Imam**:
   - **Pembaca** = hanya melihat laporan
   - **Admin** = laporan + pengaturan & kelola akun dasbor
7. Klik kartu **Dasbor Imam** di Portal. Dasbor harus langsung terbuka tanpa login.
   Bila muncul "Tiket masuk tidak sah", `KUNCI_PORTAL` di dasbor berbeda dengan Portal. Samakan, lalu **Redeploy**.

Akun yang masuk lewat Portal tidak perlu dibuat di dasbor. Akun dasbor yang lama tetap bisa login langsung.

## Langkah 9. Alihkan alamat dasbor lama

1. Di proyek Apps Script Dasbor Imam lama, buka **code.gs**, cari `function doGet()` dan ubah menjadi `function doGetLama()`.
2. Tambah berkas skrip baru `Pengalihan_Lama`, tempel isi `alat/Pengalihan_Lama.gs`, isi `ALAMAT_BARU` dengan alamat Vercel dasbor.
3. **Terapkan → Kelola deployment → ikon pensil → Versi baru → Terapkan**.

---

## Lampiran A. Akun database "baca saja" (opsional, lebih aman)

Dasbor sudah mengunci setiap pembacaan sebagai "baca saja". Langkah ini menambah pengaman kedua: walau alamatnya
bocor, akun ini tetap tidak bisa mengubah data. Ulangi untuk **setiap** proyek Neon (Jamaah, Musyawarah, KU).

1. Neon → pilih proyek (mis. Jamaah) → **SQL Editor**.
2. Tempel perintah berikut. Ganti `SANDI-ACAK-ANDA` dengan sandi acak **minimal 20 huruf & angka** (beda tiap proyek), lalu **Run**:
   ```sql
   CREATE ROLE dasbor_baca WITH LOGIN PASSWORD 'SANDI-ACAK-ANDA';
   GRANT CONNECT ON DATABASE neondb TO dasbor_baca;
   GRANT USAGE ON SCHEMA public TO dasbor_baca;
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO dasbor_baca;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO dasbor_baca;
   ```
3. Buat alamat baru dari alamat lama: ganti bagian `neondb_owner:xxxx` (sebelum tanda `@`) menjadi `dasbor_baca:SANDI-ACAK-ANDA`.
   Contoh: `postgresql://dasbor_baca:SANDI-ACAK-ANDA@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
4. Pakai alamat baru ini untuk `JAMAAH_DATABASE_URL` (dst.) di Vercel dasbor, lalu **Redeploy**.

## Lampiran B. Bila aplikasi KU masih di Google Sheets

Dasbor bisa membaca spreadsheet **KU DESA CB** lewat "jembatan" kecil (baca saja):

1. **https://script.google.com** → **Proyek baru** → beri nama `Jembatan Dasbor`.
2. Ganti seluruh isi `Code.gs` dengan isi `alat/Jembatan_Sheets.gs`. Isi `KUNCI` dengan kata acak min. 20 karakter. Simpan.
3. **Terapkan → Deployment baru → Jenis: Aplikasi web**. **Jalankan sebagai: Saya**, **Yang memiliki akses: Siapa saja**.
   Izinkan akses, salin URL Web App (`…/exec`).
4. Di Vercel dasbor tambahkan: `KU_JEMBATAN_URL` = URL tadi, `JEMBATAN_KUNCI` = kunci yang sama. **Hapus** `KU_DATABASE_URL` bila ada. **Redeploy**.

Setelah KU pindah ke Neon, isi `KU_DATABASE_URL` (database selalu didahulukan) dan jembatan boleh dihapus.

## Catatan

- Data di dasbor diperbarui paling lambat **30 detik** setelah ada perubahan di aplikasi.
- Setiap dasbor dibuka, database aplikasi lain ikut "bangun" sebentar. Pemakaian ini kecil dan tetap dalam kuota gratis Neon.
- Mengubah alamat database: Vercel → **Settings → Environment Variables**, lalu **Redeploy**. (Kolom di menu
  Pengaturan dasbor hanya menampilkan, tidak bisa diubah dari situ.)
- Semua pengguna perlu login ulang satu kali.
- Melihat daftar akun dasbor: Neon proyek **dasbor-imam** → **SQL Editor** → `SELECT * FROM v_akun;`
- Lupa password admin dasbor: jalankan di SQL Editor proyek **dasbor-imam**, lalu login `admin` / `imam123` dan segera ganti password:
  ```sql
  UPDATE properti SET nilai = (SELECT jsonb_agg(CASE WHEN a->>'u' = 'admin'
    THEN a || '{"salt":"x","hash":"e37b390e36c48ce917a44aba5d5b8a6c06526651c7791cb04000d8bd07471fde","aktif":true,"peran":"admin"}'::jsonb
    ELSE a END)::text FROM jsonb_array_elements(nilai::jsonb) a) WHERE kunci = 'AKUN';
  ```
