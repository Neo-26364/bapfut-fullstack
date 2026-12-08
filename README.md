# BAPFUT — Portal Penelitian UAP (Full-Stack) · v6

Portal **Badan Analisis dan Penelitian Fenomena Udara Tak Dikenal** (konsep lembaga fiktif) versi full-stack:

| Lapisan | Teknologi |
|---|---|
| Frontend publik | HTML + JavaScript (vanilla) + **Tailwind CSS v4** |
| Dashboard admin | HTML + JavaScript + Tailwind (utility classes) |
| Backend API | **Node.js 20+ / Express** — berjalan sebagai **Vercel Function** |
| Database | **PostgreSQL di Neon** (gratis, terhubung langsung dari Vercel) |
| Upload foto | **Vercel Blob** (produksi) / folder `uploads/` (lokal) |
| CI | **GitHub Actions** — build, cek sintaks, migrasi DB, uji API otomatis |

---

## Fitur

**Portal publik**
- 7 halaman (Beranda, Profil, Pemantauan, Database UAP, Publikasi, Pelaporan, Kontak) dengan desain v5.
- Statistik beranda & grafik kategori diambil **langsung dari database**.
- Database UAP: pencarian, filter status/kategori, **paginasi dari server**, detail kasus + foto.
- Publikasi: daftar & artikel lengkap dari database.
- **Form laporan UAP** → tersimpan di database + **upload hingga 3 foto** (maks. 4 MB total) → mendapat kode `UAP-26-XXXX`.
- **Cek status laporan** dengan kode + email pelapor.
- Form kontak → tersimpan di database.
- Proteksi: validasi server (zod), honeypot anti-spam, rate limit, cek tanda tangan file gambar (file palsu ditolak).

**Dashboard admin** (`/admin`)
- Login aman (bcrypt + JWT di cookie httpOnly, sesi 8 jam).
- Ringkasan: total kasus, laporan baru, grafik 14 hari, sebaran status, laporan terbaru.
- **Kelola kasus**: ubah status, tampilkan/sembunyikan dari publik, ringkasan publik, catatan internal, edit semua data, hapus foto, hapus kasus, **riwayat perubahan**.
- Tambah kasus manual, **ekspor CSV** (bisa dibuka di Excel).
- **CRUD publikasi** (buat, ubah, draf/terbit, hapus).
- **Pesan masuk**: tandai dibaca, balas via email, hapus.

---

## Struktur folder

```
bapfut-fullstack/
├── api/index.js              ← entry Vercel Function (semua /api/*)
├── src/
│   ├── app.js                ← aplikasi Express
│   ├── routes/public.js      ← API publik
│   ├── routes/admin.js       ← API login & admin
│   └── lib/                  ← db, auth, validasi, upload, util
├── db/schema.sql             ← struktur tabel PostgreSQL
├── scripts/                  ← migrate.js, seed.js, check-syntax.js
├── tailwind/input.css        ← sumber Tailwind (tema + komponen)
├── public/                   ← file statis yang disajikan
│   ├── index.html, 404.html
│   ├── assets/app.js         ← JavaScript portal publik
│   ├── assets/app.css        ← HASIL build Tailwind (jangan diedit manual)
│   ├── admin/                ← dashboard admin
│   └── images/               ← logo (tidak diubah) & gambar slideshow
├── server.js                 ← server lokal (npm run dev)
├── vercel.json               ← konfigurasi Vercel
├── .github/workflows/ci.yml  ← GitHub Actions
└── .env.example              ← contoh variabel lingkungan
```

---

## A. Menjalankan di komputer (lokal)

**Prasyarat:** [Node.js 20+](https://nodejs.org) dan akun [Neon](https://neon.tech) (gratis). Bisa juga memakai PostgreSQL lokal.

1. Ekstrak ZIP, buka folder di VS Code, lalu buka terminal:
   ```bash
   npm install
   ```
2. Buat database di **Neon** → *Create project* → salin **Connection string** (pilih yang *Pooled*).
3. Salin `.env.example` menjadi `.env`, lalu isi:
   ```env
   DATABASE_URL=postgresql://...neon.tech/neondb?sslmode=require
   JWT_SECRET=isi-string-acak-panjang
   ADMIN_EMAIL=admin@bapfut.local
   ADMIN_PASSWORD=PasswordKuatAnda123
   ```
   Buat `JWT_SECRET` acak dengan: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
4. Buat tabel + akun admin + data contoh:
   ```bash
   npm run db:setup
   ```
5. Jalankan:
   ```bash
   npm run dev
   ```
   - Portal: http://localhost:3000
   - Admin: http://localhost:3000/admin

`npm run dev` otomatis menjalankan Tailwind dalam mode *watch*, jadi perubahan kelas CSS langsung ter-build.

---

## B. Upload ke GitHub

```bash
git init
git add .
git commit -m "BAPFUT full-stack v6"
git branch -M main
git remote add origin https://github.com/USERNAME/bapfut-fullstack.git
git push -u origin main
```

File `.env` **tidak ikut ter-upload** (sudah ada di `.gitignore`), jadi password dan koneksi database tetap aman.

Setelah push, buka tab **Actions** di GitHub. Workflow **CI** akan otomatis membuat database Postgres sementara, menjalankan migrasi, lalu menguji API. Tanda ✅ berarti proyek aman di-deploy.

---

## C. Deploy ke Vercel

1. Masuk ke [vercel.com](https://vercel.com) dengan akun GitHub → **Add New → Project** → pilih repo `bapfut-fullstack` → **Import**.
   Framework Preset: **Other**. Pengaturan build sudah diatur oleh `vercel.json`, jadi tidak perlu diubah.
2. **Hubungkan database Neon.** Di project Vercel: **Storage → Create Database → Neon** (atau Marketplace → Neon) → *Connect*.
   `DATABASE_URL` akan terisi otomatis. Jika memakai project Neon yang sudah ada, tambahkan `DATABASE_URL` secara manual.
3. **Aktifkan upload foto.** **Storage → Create → Blob** → *Connect* ke project. `BLOB_READ_WRITE_TOKEN` akan terisi otomatis.
4. **Settings → Environment Variables**, tambahkan:
   - `JWT_SECRET` → string acak panjang
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (opsional)
5. **Isi database** (sekali saja) dari komputer Anda, memakai `DATABASE_URL` yang sama dengan yang dipakai di Vercel:
   ```bash
   npm run db:setup
   ```
6. **Deployments → Redeploy**. Selesai.
   - Cek koneksi: `https://NAMA-PROJECT.vercel.app/api/health` → harus `"db":"ok"` dan `"storage":"blob"`.
   - Admin: `https://NAMA-PROJECT.vercel.app/admin`

Setiap `git push` ke `main` akan otomatis ter-deploy ulang oleh Vercel.

> **GitHub Pages?** GitHub Pages hanya bisa menyajikan file statis. Database, login admin, dan upload tidak dapat berjalan di sana. Gunakan **GitHub untuk kode + Vercel untuk hosting**.

---

## Perintah npm

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server lokal + Tailwind watch |
| `npm start` | Server lokal tanpa watch |
| `npm run build` | Build Tailwind → `public/assets/app.css` |
| `npm run db:migrate` | Buat/perbarui tabel |
| `npm run db:seed` | Buat admin + data contoh (aman diulang) |
| `npm run db:setup` | migrate + seed |
| `npm run check` | Cek sintaks semua file JS |

Untuk mengganti password admin: isi `ADMIN_PASSWORD` baru di `.env`, lalu jalankan `ADMIN_RESET=1 npm run db:seed`.

---

## Daftar API

**Publik**
| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/api/health` | Status server, database, penyimpanan |
| GET | `/api/stats` | Statistik beranda & kategori |
| GET | `/api/cases?q=&status=&category=&page=` | Kasus publik (paginasi) |
| GET | `/api/cases/:code` | Detail kasus publik + foto |
| GET | `/api/publications?q=&type=` | Daftar publikasi |
| GET | `/api/publications/:slug` | Isi artikel |
| POST | `/api/reports` | Kirim laporan (multipart, field `evidence` untuk foto) |
| POST | `/api/reports/track` | Cek status `{code, email}` |
| POST | `/api/contact` | Kirim pesan |

**Admin** (wajib login; permintaan yang mengubah data harus JSON + header `X-Requested-With: fetch`)
`POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `GET /api/admin/summary` ·
`GET|POST /api/admin/cases` · `GET|PATCH|DELETE /api/admin/cases/:id` · `DELETE /api/admin/attachments/:id` ·
`GET|POST /api/admin/publications` · `GET|PUT|DELETE /api/admin/publications/:id` ·
`GET /api/admin/messages` · `PATCH|DELETE /api/admin/messages/:id` · `GET /api/admin/export/cases.csv`

---

## Struktur database

`admins` · `cases` (laporan & kasus, kode `UAP-YY-NNNN`) · `attachments` (foto) · `publications` · `messages` · `case_events` (riwayat perubahan). Lihat `db/schema.sql`.

---

## Mengatasi masalah

| Gejala | Penyebab & solusi |
|---|---|
| Banner kuning "Database belum dikonfigurasi" | `DATABASE_URL` kosong. Isi di `.env` (lokal) atau Environment Variables (Vercel), lalu redeploy. |
| Data kosong / error tabel tidak ada | Jalankan `npm run db:setup` ke database yang sama. |
| Login admin: "JWT_SECRET belum diatur" | Tambahkan `JWT_SECRET` di Vercel lalu redeploy. |
| Upload foto gagal di Vercel | Hubungkan **Vercel Blob** ke project (`BLOB_READ_WRITE_TOKEN`). |
| Tampilan tanpa gaya | `public/assets/app.css` belum ter-build. Jalankan `npm run build`. |
| "Terlalu banyak permintaan" | Rate limit anti-spam. Tunggu beberapa menit. |

---

## Catatan
BAPFUT adalah **konsep lembaga fiktif** untuk latihan pengembangan web. Data contoh (kasus & publikasi) bukan kejadian nyata.
Logo asli tersimpan tanpa perubahan di `public/images/logo-bapfut.png`.
