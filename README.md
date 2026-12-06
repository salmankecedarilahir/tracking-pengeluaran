# Catatan Pengeluaran Pribadi (Web Dashboard + Telegram Bot)

Aplikasi tracking pengeluaran pribadi untuk **satu pengguna** yang ringan, responsif di HP maupun laptop, menggunakan layanan gratis, dan menyinkronkan **Website Dashboard (Vercel)** dengan **Telegram Bot** menggunakan **satu database Neon PostgreSQL yang sama**.

- Catat pengeluaran lewat **Telegram Bot** → langsung muncul di **Website Dashboard**.
- Tambah, ubah, atau hapus transaksi di **Website Dashboard** → seluruh total, grafik, dan rangkuman **Telegram** berikutnya langsung mengikuti data terbaru.
- Seluruh waktu, batas hari, dan jadwal menggunakan zona waktu **`Asia/Jakarta` (WIB)** secara konsisten.

---

## Fitur Utama

### 1. Website Dashboard Pribadi (Vercel)
- **Dilindungi Password** (cookie sesi `HttpOnly` bertanda tangan HMAC-SHA256) sehingga data pribadi tidak terbuka untuk umum.
- **Ringkasan KPI Real-time**: Total hari ini (WIB), total bulan terpilih, rata-rata harian, dan kategori terbesar.
- **Grafik Interaktif Ringan**:
  - Grafik batang pengeluaran harian (klik batang tanggal untuk memfilter riwayat transaksi pada tanggal tersebut).
  - Diagram donat komposisi kategori (**Primer**, **Sekunder**, **Tersier**) dan rincian nominal setiap subkategori.
- **Rekomendasi Bulanan Berbasis Data**: Disusun dari angka transaksi nyata (sama persis dengan rangkuman Telegram), tanpa API AI berbayar dan tanpa angka buatan.
- **CRUD Transaksi Lengkap**: Tambah transaksi baru (dengan input nominal cepat & pilihan tanggal/jam WIB), edit transaksi, hapus transaksi dengan konfirmasi, serta filter berdasarkan kategori, tanggal, sumber (`Telegram` / `Web`), dan pencarian teks.

### 2. Telegram Bot Pribadi (Webhook Serverless)
- **Akses Terbatas Pemilik**: Memverifikasi header resmi `X-Telegram-Bot-Api-Secret-Token` dan hanya memproses pesan dari `TELEGRAM_ALLOWED_USER_ID` Anda (tidak bergantung pada username).
- **Alur Input Cepat Interaktif**:
  - Ketik `/input`, `input`, atau tekan tombol **➕ Input Pengeluaran**.
  - Pilih kategori utama → pilih subkategori → masukkan nominal (`25000` atau `25.000`).
  - Validasi ketat: menolak nominal `0`, negatif, desimal, atau format ambigu (seperti `25.5` atau `25,000`).
  - Status percakapan disimpan di tabel `telegram_sessions` pada Neon PostgreSQL (bukan memori server) sehingga tetap berjalan mulus di lingkungan serverless Vercel.
- **Atomik, Idempoten & Andal**: Penyimpanan transaksi Telegram + reset sesi + penandaan selesai dijalankan dalam satu transaksi database atomik (`sql.transaction`). Webhook/callback duplikat dicegah lewat `telegram_processed_updates` dan kolom unik `expenses.telegram_update_id`, serta bot tidak pernah mengirim konfirmasi sukses jika database bermasalah.
- **Perintah Lengkap**:
  - `/start` — Sambutan dan menu tombol cepat
  - `/input` atau `input` — Mencatat pengeluaran baru
  - `/hari` — Rangkuman pengeluaran hari ini (atau `/hari YYYY-MM-DD` untuk tanggal tertentu)
  - `/kemarin` — Total final sehari penuh (`00.00–23.59 WIB`) untuk tanggal kemarin
  - `/bulan` — Rangkuman pengeluaran bulan ini (atau `/bulan YYYY-MM` untuk bulan tertentu)
  - `/batal` — Membatalkan proses input yang sedang berlangsung
  - `/bantuan` — Menampilkan panduan singkat bot

### 3. Pesan Otomatis Terjadwal (`cron-job.org`)
- **08.00 WIB — Pesan Pagi**: Pengingat harian dilengkapi tombol **➕ Input Pengeluaran**.
- **23.59 WIB — Rangkuman Harian**:
  - Menampilkan total hari ini, rincian per kategori & subkategori, dan jumlah transaksi.
  - Menyertakan keterangan jelas bahwa rangkuman mencakup transaksi sampai pukul **23.59 WIB**; transaksi setelahnya tetap dicatat pada tanggal sebenarnya, tampil di dashboard, dan total final sehari penuh dapat dilihat lewat `/kemarin` (keesokan harinya) atau `/hari YYYY-MM-DD`.
- **Tanggal Terakhir Setiap Bulan — Rangkuman Bulanan Otomatis**:
  - Endpoint `23.59 WIB` otomatis mendeteksi tanggal terakhir setiap bulan berdasarkan kalender Gregorian yang benar (Januari 31, April 30, Februari 28 pada tahun biasa & 29 pada tahun kabisat — termasuk aturan abad kelipatan 100 & 400).
  - Mengirim rangkuman bulanan tepat setelah rangkuman harian: total bulan, total & persentase per kategori, rincian per subkategori, sorotan kategori & subkategori terbesar, serta rekomendasi berbasis data (perbandingan bulan lalu hanya ditampilkan jika data bulan lalu benar-benar tersedia).
  - Dilindungi tabel `scheduled_job_runs` agar scheduler yang memicu ulang tidak mengirim pesan dobel.

---

## Struktur Kategori & Subkategori

Disimpan di tabel `categories` dan `subcategories` pada Neon PostgreSQL dan dibaca bersama oleh Website & Telegram Bot:

- **🟢 Primer**
  - Makanan
  - Minuman
  - Kebutuhan rumah
- **🟡 Sekunder**
  - Nongkrong
  - Jalan sama pacar
  - Keluar sama keluarga
- **🔵 Tersier**
  - Rokok
  - Nongkrong sama teman
  - Belanja kebutuhan sendiri (non-primer)

> **Catatan**: Subkategori **Nongkrong** (Sekunder) dan **Nongkrong sama teman** (Tersier) sengaja dibedakan dengan ID terpisah dan tidak digabungkan.

---

## Arsitektur & Model Keamanan (Neon PostgreSQL)

| Komponen | Pilihan | Alasan |
| --- | --- | --- |
| Framework & API | **Next.js (App Router) + TypeScript** | Satu repositori & satu deployment gratis di Vercel untuk dashboard web, REST API, Telegram webhook, dan endpoint cron. |
| Styling | **Tailwind CSS v4** | Ringan, konsisten, dan responsif untuk HP maupun laptop. |
| Grafik | **Komponen SVG/HTML interaktif bawaan** | Tanpa dependency library grafik berat, bebas warning React 19/SSR, serta format `Rp` 100% sesuai kebutuhan. |
| Database | **Neon PostgreSQL (`@neondatabase/serverless`)** | PostgreSQL serverless dengan tier gratis yang ramah pemula dan dirancang khusus untuk Vercel Serverless Functions (koneksi HTTP + transaksi atomik + query berparameter). |
| Autentikasi Web | **Password + Cookie `HttpOnly` (HMAC-SHA256)** | Untuk 1 pengguna pribadi, sangat sederhana dirawat oleh pemula tanpa perlu layanan auth tambahan, tetap aman dengan verifikasi constant-time dan pembatasan percobaan gagal. |
| Scheduler | **cron-job.org (gratis)** | Mendukung zona waktu `Asia/Jakarta` dan custom header `X-Cron-Secret` tanpa perlu background worker di Vercel. |

### Bagaimana Keamanan Akses Bekerja di Neon PostgreSQL?

Berbeda dengan Supabase yang membuka PostgREST API publik (sehingga memerlukan RLS dan role `anon`/`service_role`), **Neon PostgreSQL tidak membuka REST API publik ke browser**. Seluruh akses database dilakukan **eksklusif dari sisi server Next.js** melalui `DATABASE_URL` (`src/lib/db.ts`), sehingga:

1. **Kredensial tidak pernah menyentuh browser**: `DATABASE_URL` hanya dibaca di server, tidak dikirim ke klien, tidak dikembalikan lewat respons API, dan otomatis disensor bila muncul di pesan error.
2. **Keamanan ditegakkan di lapisan server (Defense in Depth)**:
   - Seluruh halaman dashboard dilindungi `src/proxy.ts` + cookie sesi `HttpOnly` bertanda tangan HMAC-SHA256 (`SameSite=Lax`, `Secure` di production).
   - Seluruh endpoint data (`/api/dashboard`, `/api/expenses`, `/api/categories`) memeriksa sesi valid dan mengembalikan `401 Unauthorized` jika belum login.
   - Endpoint webhook Telegram (`/api/telegram/webhook`) memverifikasi header `X-Telegram-Bot-Api-Secret-Token` dan menolak semua pengguna selain `TELEGRAM_ALLOWED_USER_ID`.
   - Endpoint cron (`/api/cron/*`) memverifikasi header `X-Cron-Secret` atau `Authorization: Bearer <CRON_SECRET>`.
3. **Anti SQL Injection**: Seluruh query memakai tagged template berparameter (`@neondatabase/serverless`).

> ⚠️ **PERINGATAN KERAS KEAMANAN**: `DATABASE_URL` (connection string Neon), `TELEGRAM_BOT_TOKEN`, `SESSION_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `DASHBOARD_PASSWORD`, dan `CRON_SECRET` adalah **data rahasia**. **Jangan pernah menempelkannya di chat, screenshot, catatan publik, atau meng-commit file `.env.local` ke GitHub.**

---

## Panduan Setup Lengkap untuk Pemula

Ikuti langkah-langkah berikut secara berurutan. Estimasi waktu: **15–20 menit**.

### Langkah 1 — Buat Proyek Database Gratis di Neon

1. Buka [neon.tech](https://neon.tech) dan buat akun gratis (bisa login menggunakan akun GitHub Anda).
2. Klik **Create a project**.
3. Isi nama proyek, misalnya `tracking-pengeluaran`.
4. Pilih region terdekat dengan Indonesia, yaitu **Asia Pacific (Singapore)** (`aws-ap-southeast-1`).
5. Biarkan versi PostgreSQL di pilihan default (PostgreSQL 16/17), lalu klik **Create project**.

---

### Langkah 2 — Dapatkan Connection String (`DATABASE_URL`)

1. Di halaman **Project Dashboard** Neon, klik tombol **Connect**.
2. Pastikan opsi **Pooled connection** aktif (biasanya host-nya mengandung `-pooler`, cocok untuk serverless Vercel).
3. Salin connection string yang bentuknya seperti:
   ```text
   postgresql://neondb_owner:PASSWORD_ANDA@ep-nama-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
4. Simpan sementara di password manager atau langsung siapkan untuk ditempel ke `.env.local` dan Vercel pada langkah berikutnya. **Jangan bagikan string ini ke siapa pun atau menempelkannya di chat/screenshot.**

---

### Langkah 3 — Jalankan Schema SQL di Neon

1. Di menu sebelah kiri Neon Console, klik **SQL Editor**.
2. Buka file [`db/schema.sql`](./db/schema.sql) dari repository ini, lalu salin seluruh isinya.
3. Tempel ke Neon **SQL Editor**, lalu klik tombol **Run**.
4. Pastikan eksekusi sukses tanpa error. Langkah ini otomatis membuat:
   - 6 tabel (`categories`, `subcategories`, `expenses`, `telegram_sessions`, `telegram_processed_updates`, `scheduled_job_runs`),
   - indeks performa & trigger validasi subkategori,
   - data awal 3 kategori utama (**Primer**, **Sekunder**, **Tersier**) dan 9 subkategori persis sesuai spesifikasi.

> Anda boleh menjalankan ulang `db/schema.sql` kapan saja karena file ini bersifat idempoten (aman dan tidak menghapus transaksi yang sudah ada).

---

### Langkah 4 — Buat Telegram Bot & Ambil User ID Anda

1. Buka Telegram, cari **`@BotFather`**, lalu kirim `/newbot`.
2. Ikuti petunjuk untuk memberi nama bot dan username bot (harus diakhiri `bot`).
3. Simpan **HTTP API Token** → untuk `TELEGRAM_BOT_TOKEN`.
4. Cari **`@userinfobot`** di Telegram, tekan **Start**, lalu catat angka **`Id`** milik akun Anda → untuk `TELEGRAM_ALLOWED_USER_ID`.

---

### Langkah 5 — Buat Nilai Rahasia (Secret Keys) & Isi `.env.local` serta Vercel

Buat 3 teks acak yang kuat untuk `SESSION_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, dan `CRON_SECRET`. Jalankan perintah berikut 3 kali di terminal:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

#### A. Menjalankan di Komputer Lokal (`.env.local`)
1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env.local`:
   ```powershell
   Copy-Item .env.example .env.local
   ```
3. Buka `.env.local` (file ini otomatis diabaikan oleh `.gitignore`) dan isi seluruh variabel:
   - `APP_BASE_URL=http://localhost:3000`
   - `DATABASE_URL=<tempel Pooled Connection String dari Neon>`
   - `DASHBOARD_PASSWORD=<password login dashboard pilihan Anda>`
   - `SESSION_SECRET=<hasil random 1>`
   - `TELEGRAM_BOT_TOKEN=<token dari @BotFather>`
   - `TELEGRAM_WEBHOOK_SECRET=<hasil random 2>`
   - `TELEGRAM_ALLOWED_USER_ID=<angka ID dari @userinfobot>`
   - `CRON_SECRET=<hasil random 3>`
4. Jalankan server lokal:
   ```bash
   npm run dev
   ```
5. Buka `http://localhost:3000` di browser dan login menggunakan `DASHBOARD_PASSWORD`.

#### B. Deploy ke Vercel
1. Push perubahan terbaru ke repository GitHub Anda (`https://github.com/salmankecedarilahir/tracking-pengeluaran`).
2. Buka [vercel.com](https://vercel.com) → proyek `tracking-pengeluaran` (atau **Add New… → Project** jika baru pertama kali).
3. Buka menu **Settings → Environment Variables**:
   - **Hapus** variabel lama `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` jika sebelumnya pernah ditambahkan.
   - **Tambahkan / pastikan terisi** seluruh 8 variabel berikut untuk **Production** (dan Preview jika perlu):
     - `APP_BASE_URL` (contoh: `https://tracking-pengeluaran-xxxx.vercel.app`, tanpa `/` di belakang)
     - `DATABASE_URL` (Pooled Connection String dari Neon)
     - `DASHBOARD_PASSWORD`
     - `SESSION_SECRET`
     - `TELEGRAM_BOT_TOKEN`
     - `TELEGRAM_WEBHOOK_SECRET`
     - `TELEGRAM_ALLOWED_USER_ID`
     - `CRON_SECRET`
4. Klik **Deploy** (atau **Redeploy** agar environment variable baru aktif).

---

### Langkah 6 — Hubungkan Telegram Bot & Webhook

Telegram mewajibkan URL webhook berupa **HTTPS** (URL Vercel Anda).

#### Cara 1 — Otomatis dengan Script Bawaan (Paling Mudah)
Pastikan `.env.local` Anda sudah berisi `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, dan `APP_BASE_URL` yang mengarah ke URL HTTPS Vercel Anda, lalu jalankan:

```bash
npm run telegram:setup
```

Script ini otomatis mendaftarkan webhook beserta `secret_token` dan mengatur menu perintah bot di Telegram.

#### Cara 2 — Manual lewat PowerShell (Windows)
```powershell
$BOT_TOKEN = "ISI_TELEGRAM_BOT_TOKEN"
$WEBHOOK_URL = "https://DOMAIN-VERCEL-ANDA.vercel.app/api/telegram/webhook"
$WEBHOOK_SECRET = "ISI_TELEGRAM_WEBHOOK_SECRET"

Invoke-RestMethod -Method Post `
  -Uri "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" `
  -ContentType "application/json" `
  -Body (@{
    url = $WEBHOOK_URL
    secret_token = $WEBHOOK_SECRET
    allowed_updates = @("message", "callback_query")
  } | ConvertTo-Json)
```

---

### Langkah 7 — Atur Pesan Otomatis di `cron-job.org` (Gratis)

Buat **2 cron job** di [cron-job.org](https://cron-job.org):

#### Cron Job 1 — Pengingat Pagi (08.00 WIB)
- **Title**: `Pengingat Pagi Pengeluaran`
- **URL**: `https://DOMAIN-VERCEL-ANDA.vercel.app/api/cron/morning`
- **Execution schedule**: Every day at **08:00**
- **Timezone**: **`Asia/Jakarta`**
- **Request method**: `POST` (atau `GET`)
- **Advanced → Headers**:
  - Key: `X-Cron-Secret`
  - Value: `<sama persis dengan CRON_SECRET di Vercel>`

#### Cron Job 2 — Rangkuman Harian & Akhir Bulan (23.59 WIB)
- **Title**: `Rangkuman Harian & Bulanan Pengeluaran`
- **URL**: `https://DOMAIN-VERCEL-ANDA.vercel.app/api/cron/daily-summary`
- **Execution schedule**: Every day at **23:59**
- **Timezone**: **`Asia/Jakarta`**
- **Request method**: `POST` (atau `GET`)
- **Advanced → Headers**:
  - Key: `X-Cron-Secret`
  - Value: `<sama persis dengan CRON_SECRET di Vercel>`

---

### Langkah 8 — Uji Transaksi dari Telegram & Dashboard

Setelah semua langkah di atas selesai, lakukan pengujian dua arah berikut untuk memastikan website dan bot sudah terhubung ke database Neon yang sama:

1. **Uji dari Telegram → Dashboard**:
   - Buka bot Anda di Telegram, tekan `/start`, lalu tekan **➕ Input Pengeluaran**.
   - Pilih **Primer → Makanan**, ketik `25.000`.
   - Pastikan bot membalas `✅ Pengeluaran berhasil dicatat!`.
   - Buka website dashboard Vercel Anda, login, lalu muat ulang halaman → transaksi `Makanan Rp25.000` dengan lencana **Telegram** harus langsung muncul.
2. **Uji dari Dashboard → Telegram**:
   - Di dashboard web, klik **+ Catat Pengeluaran**, tambahkan transaksi uji coba (atau edit/hapus transaksi tadi).
   - Kembali ke Telegram dan ketik `/hari` → total dan rincian harus langsung mengikuti perubahan terbaru dari dashboard.
3. **Uji Pesan Terjadwal (opsional)**:
   - Di `cron-job.org`, jalankan **Test run** pada job pagi/harian. Jika ingin menguji ulang di hari yang sama, Anda bisa menambahkan `?force=true` sementara pada URL test (jangan pakai `?force=true` untuk jadwal rutin).

---

## Opsi Migrasi Data Lama dari Supabase (Jika Ada)

- **Jika Supabase sebelumnya belum pernah diisi data transaksi**:
  Anda **tidak perlu melakukan migrasi data apa pun**. Cukup jalankan `db/schema.sql` di Neon Console SQL Editor dan langsung pakai aplikasi.
- **Jika ternyata sudah ada data transaksi di Supabase yang ingin dipindahkan**:
  Aplikasi ini **tidak** menyentuh atau menghapus data lama di Supabase. Anda dapat memindahkan data lama secara aman (read-only dari Supabase) dengan salah satu cara berikut setelah menjalankan `db/schema.sql` di Neon:
  1. **Cara termudah (Export/Import CSV via Table Editor)**:
     - Di Supabase Dashboard → **Table Editor** → pilih tabel `expenses` → klik **Export to CSV**.
     - Pastikan tabel `categories` dan `subcategories` di Neon sudah dibuat oleh `db/schema.sql` (dan tambahkan subkategori kustom dulu jika dulu pernah membuat tambahan).
     - Impor file CSV tersebut ke tabel `public.expenses` di Neon (lewat `psql` dengan perintah `\copy public.expenses FROM 'expenses.csv' WITH (FORMAT csv, HEADER true);`).
  2. **Cara via `pg_dump` (jika sudah terpasang PostgreSQL CLI)**:
     - Ekspor data saja dari Supabase (tanpa menghapus data lama):
       ```bash
       pg_dump --data-only --table=public.expenses "SUPABASE_DIRECT_DB_URL" > expenses_backup.sql
       ```
     - Impor ke Neon:
       ```bash
       psql "NEON_DATABASE_URL" < expenses_backup.sql
       ```

---

## Cara Menambah atau Mengubah Kategori di Masa Mendatang

Karena website dan Telegram bot sama-sama membaca tabel `categories` dan `subcategories` dari Neon PostgreSQL, jalankan SQL sederhana di **Neon Console → SQL Editor**:

```sql
-- Contoh menambah subkategori baru ke kategori Sekunder
INSERT INTO public.subcategories (id, category_id, name, sort_order, is_active)
VALUES ('sekunder_olahraga', 'sekunder', 'Olahraga', 4, TRUE);
```

Untuk menyembunyikan subkategori lama tanpa menghapus riwayat transaksi sebelumnya:

```sql
UPDATE public.subcategories
SET is_active = FALSE
WHERE id = 'tersier_rokok';
```

---

## Perintah Pengembangan & Pengujian

```bash
npm run dev        # Jalankan server development lokal
npm test           # Jalankan seluruh unit test (Vitest)
npm run typecheck  # Periksa tipe TypeScript
npm run lint       # Periksa kualitas kode dengan ESLint
npm run build      # Uji build produksi (sama seperti proses build Vercel)
```
