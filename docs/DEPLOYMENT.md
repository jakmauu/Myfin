# Panduan Deployment MYFIN (Vercel + Turso Gratis & Self-Hosted)

## Opsi 1 (Gratis Rp0/bulan — Direkomendasikan): Vercel + Turso SQLite

MYFIN siap langsung di-deploy **Full-Stack (Frontend PWA + Backend Express API)** ke **Vercel Hobby (Gratis)** dengan penyimpanan permanen **Turso SQLite Cloud (Gratis hingga 5 GB)**.

### Langkah 1 — Buat Database SQLite Gratis di Turso
1. Buka [turso.tech](https://turso.tech) dan login menggunakan akun GitHub Anda.
2. Klik **Create Database** → beri nama `myfin` → pilih region terdekat (misalnya **Singapore / `sin`**).
3. Buka database `myfin` → klik **Create Token** (pilih akses **Read & Write**, durasi **No expiration**).
4. Salin 2 nilai ini:
   - `TURSO_DATABASE_URL` (contoh: `libsql://myfin-username.aws-ap-southeast-1.turso.io`)
   - `TURSO_AUTH_TOKEN` (token JWT panjang dari Turso)

### Langkah 2 — Import Repo GitHub ke Vercel
1. Buka [vercel.com](https://vercel.com) → login dengan GitHub → **Add New → Project**.
2. Pilih repository GitHub Anda (`jakmauu/Myfin`).
3. Konfigurasi build otomatis terbaca dari `vercel.json`:
   - **Build Command:** `npm run build`
   - **Output Directory:** `frontend/dist`
4. Tambahkan **Environment Variables** berikut di Vercel (untuk Production):
   - `NODE_ENV` = `production`
   - `TURSO_DATABASE_URL` = *(tempel URL Turso Anda)*
   - `TURSO_AUTH_TOKEN` = *(tempel Token Turso Anda)*
   - `SESSION_SECRET` = *(string acak minimal 32 karakter, misalnya buat dengan `openssl rand -hex 32`)*
   - `MYFIN_SETUP_TOKEN` = *(kata rahasia sementara minimal 12 karakter untuk membuat akun pertama kali lewat browser)*
   - `COOKIE_SECURE` = `true`
   - `TRUST_PROXY` = `1`
   - `DEFAULT_TIMEZONE` = `Asia/Jakarta`
5. Klik **Deploy** dan tunggu hingga selesai (~1–2 menit).

### Langkah 3 — Buat Akun Pertama Anda di Browser
1. Buka URL HTTPS Vercel Anda (contoh: `https://myfin-xxxx.vercel.app`).
2. Karena database baru masih kosong dan `MYFIN_SETUP_TOKEN` aktif, halaman akan menampilkan form **Create Personal Account**.
3. Masukkan:
   - **One-Time Setup Token** (sesuai `MYFIN_SETUP_TOKEN` di Vercel)
   - **Username** Anda (3–32 karakter)
   - **Password** Anda (minimal 10 karakter)
4. Klik **Create Account & Sign In**.
5. **Sangat disarankan:** Setelah akun berhasil dibuat, hapus variabel `MYFIN_SETUP_TOKEN` di Vercel Dashboard (meskipun endpoint setup sudah otomatis terkunci permanen begitu 1 akun tercipta).

### Langkah 4 — Install MYFIN di iPhone (PWA)
1. Buka URL HTTPS Vercel MYFIN di **Safari** iPhone.
2. Login dengan akun Anda.
3. Ketuk tombol **Share** → **Add to Home Screen** → **Add**.
4. Buka ikon **MYFIN** dari layar utama iPhone!

---

## Opsi 2: Self-Hosted (Docker / Node.js Langsung + SQLite Lokal)
Jika suatu saat ingin menjalankan MYFIN secara mandiri di VPS atau mini-PC dengan file SQLite lokal (`./data/myfin.db`):
1. Salin `.env.example` ke `.env`, kosongkan `TURSO_DATABASE_URL`, isi `SESSION_SECRET`.
2. Jalankan dengan Docker:
   ```bash
   docker compose --profile https up -d --build
   docker compose exec myfin node backend/dist/cli/setupUser.js
   ```
   Atau tanpa Docker (Node.js 22):
   ```bash
   npm install && npm run build
   npm run migrate && npm run setup-user
   npm start
   ```
