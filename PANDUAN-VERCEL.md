# Panduan Deploy PesenAja ke Vercel

Panduan langkah demi langkah menaruh PesenAja online di **Vercel** —
frontend **dan** backend-nya, dalam **satu domain** yang sama.

> **Baca dulu — batas jujur deploy Vercel (penting):**
> - Di Vercel, backend berjalan sebagai *Serverless Function*
>   (`api/index.js` → `server/handler.mjs`). Filesystem serverless bersifat
>   **sementara**: data runtime (`db.json`) disimpan di `/tmp` dan **bisa
>   hilang** saat instance Vercel di-restart, redeploy, atau lama tidak
>   dipakai — pesanan & data yang tersimpan ikut hilang dan aplikasi akan
>   mengisi katalog awal lagi.
> - Jadi jalur Vercel ini cocok untuk: **mencoba online, demo ke keluarga,
>   dan uji QR dari HP beneran.**
> - Untuk **operasional restoran harian**, jalur produksi tetap:
>   **VPS/Docker** (data persisten di volume — lihat `README.md` bagian
>   Deploy Opsi A), atau backend **Supabase/PostgreSQL** (folder `supabase/`).
> - Payment tetap **SANDBOX** di semua jalur, sampai verifikasi gateway
>   live atas nama orang tua selesai (lihat `README.md` bagian Status
>   Payment).

---

## 0. Yang terjadi setelah deploy

| Bagian | Di Vercel dilayani oleh |
|---|---|
| Halaman aplikasi (React) | File statis dari `client/dist` (hasil `npm run build`) |
| API `/api/*` | Serverless Function `api/index.js` (kode server yang sama dengan versi VPS) |
| Halaman pelanggan QR | Tetap terpisah: `/pesan/<token-QR-meja>` di domain yang sama, tanpa PIN |
| Aplikasi staf | `/` — dibuka dengan layar login PIN (PIN admin: **123456**) |

`vercel.json` di paket ini sudah mengatur semuanya: build command,
folder output, dan rewrite `/api/*` → function serta fallback SPA.
Kamu **tidak perlu mengubah file apa pun** untuk mengikuti panduan ini.

---

## 1. Persiapan

1. Ekstrak ZIP PesenAja, masuk ke folder **`pesenaja/`** (folder yang berisi
   `package.json`, `vercel.json`, `client/`, `server/`, `api/`).
2. Buat akun **Vercel** (gratis) di https://vercel.com — bisa daftar pakai
   akun GitHub.
3. Pilih salah satu cara deploy di bawah:
   - **Cara A — lewat GitHub (disarankan):** setiap kali kamu push perubahan
     ke GitHub, Vercel otomatis men-deploy ulang.
   - **Cara B — lewat Vercel CLI:** deploy langsung dari folder di
     komputer, tanpa GitHub.

---

## 2. Cara A — Deploy lewat GitHub + Dashboard Vercel

1. Buat repository baru di GitHub (mis. nama `pesenaja`), lalu push folder
   `pesenaja/` ke repository itu:

   ```bash
   cd pesenaja
   git init
   git add .
   git commit -m "PesenAja"
   git branch -M main
   git remote add origin https://github.com/<username-kamu>/pesenaja.git
   git push -u origin main
   ```

   (File `.env` asli dan `data/db.json` sudah masuk `.gitignore` — yang
   ter-push hanya source code, aman.)

2. Di dashboard Vercel: **Add New… → Project** → pilih repository
   `pesenaja` → **Import**.
3. Di layar *Configure Project*:
   - **Framework Preset:** `Other`
   - **Root Directory:** biarkan `.` (folder repository = folder `pesenaja/`)
   - **Build Command** & **Output Directory:** otomatis terbaca dari
     `vercel.json` (`npm run build` → `client/dist`). Jangan diubah.
4. (Opsional) Buka **Environment Variables**, tambahkan:
   - `PAYMENT_MODE` = `sandbox`
5. Klik **Deploy**. Tunggu sampai build selesai (biasanya 1–3 menit).
6. Vercel memberi domain seperti `pesenaja-xxxx.vercel.app` — itulah
   alamat online PesenAja kamu. Domain ini bisa diganti / ditambah
   domain sendiri nanti di **Settings → Domains**.

> Kalau repository kamu berisi folder lain dan `pesenaja/` hanya subfolder,
> set **Root Directory** ke `pesenaja` di langkah 3.

---

## 3. Cara B — Deploy lewat Vercel CLI

Syarat: Node.js 18+ sudah terpasang (sama seperti syarat menjalankan lokal).

```bash
cd pesenaja
npm install -g vercel     # install CLI (satu kali)
vercel login              # masuk pakai akun Vercel kamu
vercel                    # deploy percobaan (preview) — jawab pertanyaan:
                          #   Set up and deploy?  → Y
                          #   Project name        → pesenaja
                          #   sisanya             → Enter (bawaan dari vercel.json)
vercel --prod             # deploy ke domain produksi
```

Setelah `vercel --prod` selesai, CLI menampilkan URL produksi — buka URL
itu untuk memeriksa aplikasi.

---

## 4. Pemeriksaan setelah deploy (wajib, 5 menit)

1. Buka domain Vercel kamu → muncul layar **“Masuk Staf”**.
2. Masuk dengan PIN admin **`123456`** → kamu masuk sebagai Admin.
   - Kalau PIN ditolak, API belum terhubung — lihat Troubleshooting.
3. Buka **Admin → Karyawan**: staf contoh (Budi Santoso, Kasir Utama,
   Sari Wulandari) sudah punya PIN acak dari server. Bagikan PIN itu ke
   orangnya masing-masing, atau klik **🎲 Ganti PIN** untuk membuat ulang.
4. Buka **Admin → Meja & QR**: di kartu **Meja 12** tertulis link web
   lengkapnya (`https://<domain-kamu>/pesan/<token>`) — klik
   **🔗 Salin Link** untuk menyalinnya. Sejak **v1.2.0** link lengkap
   itulah isi QR mejanya.
5. **Uji QR pakai kamera HP beneran:** pindai QR Meja 12 → HP harus
   menampilkan **tautan web** (`https://<domain-kamu>/…`), bukan nomor/
   token saja → ketuk tautan itu → halaman pelanggan khusus Meja 12
   terbuka (tanpa PIN, tanpa menu staf — memang terpisah dari aplikasi
   staf). Lolos uji ini = QR siap dicetak. Unduh/cetak ulang semua QR
   dari halaman ini setelah deploy v1.2.0 — cetakan dari versi lama
   tidak berisi link web.
6. Uji alur: pesan **Nasi Goreng Spesial (Rp 35.000)** → total harus
   **Rp 40.600** (pajak 11% Rp 3.850 + service 5% Rp 1.750) → lanjutkan
   di KDS → Waiter → Kasir (QRIS sandbox / Tunai) sampai selesai.
7. Cek API langsung (opsional): buka `https://<domain-kamu>/api/health`
   → harus tampil `{"ok":true,"app":"PesenAja","mode":"sandbox"}`.

Ingat batas di bagian atas panduan: data di Vercel bisa ter-reset.
Jangan pakai deployment Vercel ini untuk mencatat pesanan beneran
sehari-hari — itu tugas deployment VPS/Docker.

---

## 5. Update / redeploy

- **Cara A (GitHub):** cukup `git push` — Vercel men-deploy ulang otomatis.
- **Cara B (CLI):** jalankan lagi `vercel --prod` dari folder `pesenaja/`.
- Setiap redeploy, data runtime di Vercel mulai lagi dari katalog awal
  (sesuai catatan filesystem sementara di atas).

---

## 6. Troubleshooting

| Gejala | Penyebab & cara mengatasi |
|---|---|
| Build gagal di Vercel | Cek log build di dashboard. Pastikan Root Directory menunjuk folder yang berisi `package.json` + `vercel.json` (folder `pesenaja/`), dan versi Node di **Settings → General → Node.js Version** adalah 18+ (disarankan 20/22). |
| Layar putih total, Console: `TypeError: 'ownKeys' on proxy: trap result did not include 'prototype'` | Itu bug paket **v1.1.0** (Proxy `FIELDS` bertarget function di `client/src/App.tsx`). Sudah diperbaiki di **v1.1.1**: ganti isi repo/folder deploy dengan paket v1.1.1, lalu redeploy (push ke GitHub / `vercel --prod`) dan hard-refresh browser (Ctrl+Shift+R). Deploy lama tidak sembuh sendiri. |
| Halaman tampil, tapi login PIN selalu gagal / data tidak muncul | API belum jalan. Buka `/api/health` di domain kamu: kalau bukan JSON `ok:true`, periksa `vercel.json` (rewrite `/api/(.*)` → `/api/index.js` harus ada) lalu redeploy. |
| `/api/health` tampil `404` | Function tidak ditemukan — biasanya Root Directory salah, atau file `api/index.js` tidak ikut ter-push/ter-deploy. |
| Data & pesanan hilang sendiri | Itu batas filesystem sementara Vercel (`/tmp`) — bukan bug. Untuk data persisten pindah ke VPS/Docker atau Supabase (lihat `README.md`). |
| QR meja mengarah ke domain lama | Token QR tidak berubah, tapi QR yang **dicetak** berisi domain. Setelah ganti domain, cetak ulang QR dari **Admin → Meja & QR**. |
| QR dipindai cuma muncul nomor/token, bukan link web | Itu QR dari paket **≤ v1.1.1** (pola hiasan, bukan QR asli berisi link). Sudah diperbaiki di **v1.2.0**: ganti isi repo dengan paket v1.2.0, redeploy, buka Admin **dari domain final**, lalu unduh/cetak ulang semua QR meja dan uji pindai pakai kamera HP — hasil pindai harus berupa tautan `https://…`. |
| QR dipindai muncul link tapi hanya ada tombol "Salin teks", tidak bisa langsung dibuka | Itu QR **v1.2.0** (`https://…/#/pesan/…`): link ber-'#' dibaca sebagian pemindai (mis. bawaan Xiaomi/MIUI) sebagai teks biasa. Sudah diperbaiki di **v1.2.1** (URL path bersih `https://…/pesan/<token>`): update repo ke v1.2.1, redeploy, lalu unduh/cetak ulang semua QR meja dari Admin di domain final. |
| Mau domain sendiri (mis. `pesan.restokeluarga.id`) | Dashboard Vercel → **Settings → Domains** → tambahkan domain, lalu ikuti instruksi DNS dari Vercel sampai statusnya *Valid*. |

---

## 7. Ringkasan perbedaan jalur deploy

| Jalur | Data | Cocok untuk |
|---|---|---|
| **Vercel** (panduan ini) | Sementara (`/tmp`, bisa reset) | Coba online, demo, uji QR di HP |
| **VPS + Docker** (`README.md` Opsi A) | Persisten (volume Docker) | **Produksi restoran harian** |
| **Supabase** (folder `supabase/`) | PostgreSQL persisten | Naik kelas: banyak perangkat / cabang |

Payment di semua jalur tetap **sandbox** sampai verifikasi gateway live
atas nama orang tua selesai.
