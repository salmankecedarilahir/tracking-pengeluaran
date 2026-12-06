# Catatan Pengeluaran Pribadi (Web Dashboard + Telegram Bot)

Aplikasi tracking pengeluaran pribadi untuk **satu pengguna** yang ringan, responsif di HP maupun laptop, menggunakan layanan gratis, dan menyinkronkan **Website Dashboard (Vercel)** dengan **Telegram Bot** menggunakan **satu database Supabase yang sama**.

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
  - Status percakapan disimpan di tabel `telegram_sessions` di Supabase (bukan memori server) sehingga tetap berjalan mulus di lingkungan serverless Vercel.
- **Idempoten & Andal**: Menangani webhook/callback duplikat lewat tabel `telegram_processed_updates` dan kolom unik `expenses.telegram_update_id`, serta tidak pernah mengirim konfirmasi sukses jika database bermasalah.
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

---

## Struktur Kategori & Subkategori

Disimpan di tabel `categories` dan `subcategories` pada Supabase dan dibaca bersama oleh Website & Telegram Bot:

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

## Arsitektur & Pilihan Teknis

| Komponen | Pilihan | Alasan |
| --- | --- | --- |
| Framework & API | **Next.js (App Router) + TypeScript** | Satu repositori & satu deployment gratis di Vercel untuk dashboard web, REST API, Telegram webhook, dan endpoint cron. |
| Styling | **Tailwind CSS v4** | Ringan, konsisten, dan cepat dibuat responsif untuk HP maupun laptop. |
| Grafik | **Komponen SVG/HTML interaktif bawaan** | Tanpa dependency library grafik besar (lebih ringan, bebas warning React 19/SSR, serta tampilan & format `Rp` 100% sesuai kebutuhan). |
| Database | **Supabase (PostgreSQL)** | Tier gratis sangat mencukupi untuk pemakaian pribadi. Seluruh akses database dilakukan **hanya dari sisi server** menggunakan `service_role` key, sedangkan **Row Level Security (RLS)** diaktifkan tanpa policy publik sehingga publik tidak bisa mengakses tabel secara langsung. |
| Autentikasi Web | **Password + Cookie `HttpOnly` (HMAC-SHA256)** | Untuk 1 pengguna pribadi, jauh lebih sederhana dirawat oleh pemula dibanding setup OAuth/email provider, tetap aman dengan verifikasi constant-time, cookie bertanda tangan, dan pembatasan percobaan gagal. |
| Scheduler | **cron-job.org (gratis)** | Vercel tidak menjalankan proses background terus-menerus dan cron bawaan tier Hobby terbatas. `cron-job.org` gratis, mendukung zona waktu `Asia/Jakarta`, serta mendukung custom header `X-Cron-Secret`. |

---

## Panduan Setup Lengkap untuk Pemula

Ikuti langkah-langkah berikut secara berurutan. Estimasi waktu: **15–20 menit**.

### Langkah 1 — Siapkan Database Supabase (Gratis)

1. Buka [supabase.com](https://supabase.com), buat akun gratis, lalu klik **New Project**.
2. Pilih region terdekat (misalnya **Singapore**), isi password database, dan tunggu proyek selesai dibuat.
3. Di menu sebelah kiri, buka **SQL Editor** → klik **New query**.
4. Salin seluruh isi file [`supabase/schema.sql`](./supabase/schema.sql), tempel ke editor, lalu klik **Run**.
   - Langkah ini otomatis membuat seluruh tabel (`categories`, `subcategories`, `expenses`, `telegram_sessions`, `telegram_processed_updates`, `scheduled_job_runs`), trigger validasi, data awal kategori, serta mengaktifkan Row Level Security (RLS).
5. Buka **Project Settings → API**, lalu catat dua nilai berikut:
   - **Project URL** → untuk `SUPABASE_URL`
   - **service_role** key (klik *Reveal*) → untuk `SUPABASE_SERVICE_ROLE_KEY`

> **PENTING**: Jangan pernah membagikan `SUPABASE_SERVICE_ROLE_KEY` atau menaruhnya di file kode yang di-commit ke GitHub.

---

### Langkah 2 — Buat Telegram Bot & Ambil User ID Anda

1. Buka Telegram, cari **`@BotFather`**, lalu kirim `/newbot`.
2. Ikuti petunjuk untuk memberi nama bot dan username bot (harus diakhiri `bot`).
3. Simpan **HTTP API Token** yang diberikan `@BotFather` → untuk `TELEGRAM_BOT_TOKEN`.
4. Cari **`@userinfobot`** di Telegram, tekan **Start**, lalu catat angka **`Id`** milik akun Anda → untuk `TELEGRAM_ALLOWED_USER_ID`.
   - Bot hanya akan melayani angka User ID ini. Orang lain yang menemukan bot Anda tidak bisa melihat atau mencatat data apa pun.

---

### Langkah 3 — Buat Nilai Rahasia (Secret Keys)

Anda membutuhkan 3 teks acak yang kuat untuk:
- `SESSION_SECRET` (minimal 32 karakter)
- `TELEGRAM_WEBHOOK_SECRET` (huruf, angka, `-`, atau `_`, minimal 24 karakter)
- `CRON_SECRET` (minimal 24 karakter)

Cara termudah membuatnya lewat terminal (Node.js):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Jalankan perintah tersebut 3 kali untuk mendapatkan 3 nilai acak yang berbeda.

---

### Langkah 4 — Menjalankan di Komputer Lokal (Opsional untuk Uji Coba)

1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env.local`:
   ```bash
   # PowerShell (Windows)
   Copy-Item .env.example .env.local
   ```
3. Buka `.env.local` dan isi seluruh nilai variabel (gunakan `APP_BASE_URL=http://localhost:3000` untuk lokal).
4. Jalankan server lokal:
   ```bash
   npm run dev
   ```
5. Buka `http://localhost:3000` di browser dan login menggunakan `DASHBOARD_PASSWORD` yang Anda atur.

---

### Langkah 5 — Deploy ke Vercel (Gratis)

1. Push repository ini ke GitHub Anda (`https://github.com/salmankecedarilahir/tracking-pengeluaran`).
2. Buka [vercel.com](https://vercel.com), login dengan GitHub, klik **Add New… → Project**, lalu pilih repository `tracking-pengeluaran`.
3. Sebelum klik **Deploy**, buka bagian **Environment Variables** dan masukkan seluruh variabel berikut (sesuai `.env.example`):
   - `APP_BASE_URL` — isi sementara setelah deploy pertama selesai (contoh: `https://tracking-pengeluaran-xxxx.vercel.app`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DASHBOARD_PASSWORD`
   - `SESSION_SECRET`
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_WEBHOOK_SECRET`
   - `TELEGRAM_ALLOWED_USER_ID`
   - `CRON_SECRET`
4. Klik **Deploy**.
5. Setelah mendapatkan URL HTTPS dari Vercel (misalnya `https://tracking-pengeluaran.vercel.app`), pastikan variabel `APP_BASE_URL` di Vercel Settings diisi URL tersebut (tanpa garis miring `/` di belakang), lalu lakukan **Redeploy** satu kali jika baru ditambahkan.

---

### Langkah 6 — Daftarkan Webhook Telegram

Telegram mengharuskan URL webhook berupa **HTTPS** (URL Vercel Anda).

#### Cara 1 — Otomatis dengan Script Bawaan (Paling Mudah)
Pastikan `.env.local` Anda sudah berisi `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, dan `APP_BASE_URL` yang mengarah ke URL Vercel (`https://...`), lalu jalankan:

```bash
npm run telegram:setup
```

Script ini otomatis:
1. Mendaftarkan webhook ke `https://<domain-vercel>/api/telegram/webhook` lengkap dengan `secret_token`.
2. Mendaftarkan menu perintah (`/start`, `/input`, `/hari`, `/kemarin`, `/bulan`, `/batal`, `/bantuan`) di aplikasi Telegram.

#### Cara 2 — Manual lewat PowerShell (Windows)
Ganti placeholder di bawah dengan nilai Anda:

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

Setelah berhasil, buka bot Anda di Telegram dan tekan **Start** (`/start`) untuk mencoba mencatat pengeluaran pertama!

---

### Langkah 7 — Atur Pesan Otomatis di `cron-job.org` (Gratis)

Anda **hanya perlu membuat 2 cron job** di [cron-job.org](https://cron-job.org) (karena endpoint `23.59 WIB` otomatis mengirim rangkuman bulanan pada tanggal terakhir setiap bulan):

#### Cron Job 1 — Pesan Pagi (08.00 WIB)
- **Title**: `Pengingat Pagi Pengeluaran`
- **URL**: `https://DOMAIN-VERCEL-ANDA.vercel.app/api/cron/morning`
- **Execution schedule**: Every day at **08:00**
- **Timezone**: **`Asia/Jakarta`**
- **Request method**: `POST` (atau `GET`)
- **Advanced → Headers** (tambahkan 1 header):
  - Key: `X-Cron-Secret`
  - Value: `<isi sama persis dengan CRON_SECRET di Vercel>`

#### Cron Job 2 — Rangkuman Harian & Akhir Bulan (23.59 WIB)
- **Title**: `Rangkuman Harian & Bulanan Pengeluaran`
- **URL**: `https://DOMAIN-VERCEL-ANDA.vercel.app/api/cron/daily-summary`
- **Execution schedule**: Every day at **23:59**
- **Timezone**: **`Asia/Jakarta`**
- **Request method**: `POST` (atau `GET`)
- **Advanced → Headers** (tambahkan 1 header):
  - Key: `X-Cron-Secret`
  - Value: `<isi sama persis dengan CRON_SECRET di Vercel>`

> **Tips Uji Coba Cron**: Anda bisa menekan tombol **Test run** di `cron-job.org`. Jika ingin mengirim ulang di hari yang sama khusus saat testing, tambahkan `?force=true` sementara pada URL test (jangan pakai `?force=true` di jadwal rutin agar idempotensi tetap mencegah pesan ganda).

---

## Cara Menambah atau Mengubah Kategori di Masa Mendatang

Karena website dan Telegram bot sama-sama membaca tabel `categories` dan `subcategories` dari Supabase, Anda cukup menjalankan SQL sederhana di **Supabase SQL Editor** tanpa perlu mengubah kode:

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

## Ringkasan Keamanan

- Tidak ada token, password, atau service role key yang disimpan di repository.
- Seluruh tabel Supabase dilindungi **Row Level Security (RLS)** tanpa policy publik.
- Kredensial Supabase hanya digunakan di sisi server Next.js.
- Dashboard web dilindungi `src/proxy.ts` + cookie `HttpOnly` bertanda tangan HMAC-SHA256 (`SameSite=Lax`, `Secure` di production) + pembatasan percobaan gagal login.
- Webhook Telegram memvalidasi `X-Telegram-Bot-Api-Secret-Token` secara constant-time dan membatasi akses hanya ke `TELEGRAM_ALLOWED_USER_ID`.
- Endpoint cron memvalidasi header `X-Cron-Secret` / `Authorization: Bearer <CRON_SECRET>` secara constant-time dan dilindungi tabel idempotensi `scheduled_job_runs`.

---

## Perintah Pengembangan & Pengujian

```bash
npm run dev        # Jalankan server development lokal
npm test           # Jalankan seluruh unit test (Vitest)
npm run typecheck  # Periksa tipe TypeScript
npm run lint       # Periksa kualitas kode dengan ESLint
npm run build      # Uji build produksi (sama seperti proses build Vercel)
```
