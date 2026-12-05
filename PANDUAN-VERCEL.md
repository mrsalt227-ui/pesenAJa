# Panduan Deploy PesenAja ke Vercel

Panduan langkah demi langkah menaruh PesenAja online di **Vercel** —
frontend **dan** backend-nya, dalam **satu domain** yang sama.

> **Baca dulu — soal data di Vercel (penting):**
> - Di Vercel, backend berjalan sebagai *Serverless Function*
>   (`api/index.js` → `server/handler.mjs`). Filesystem serverless bersifat
>   **sementara**: TANPA penyimpanan eksternal, data runtime (`db.json`)
>   disimpan di `/tmp` dan **bisa hilang** saat instance Vercel di-restart,
>   redeploy, atau lama tidak dipakai — pesanan & data yang tersimpan ikut
>   hilang, token QR meja berubah, dan aplikasi mengisi katalog awal lagi.
> - **Sejak v1.3.0 ada jalan keluarnya:** aktifkan **penyimpanan permanen
>   Supabase** (bagian 5 di bawah — jalankan 1 file SQL sekali + isi 2
>   Environment Variables). Setelah itu data tersimpan permanen di proyek
>   Supabase kamu: redeploy tidak lagi menghapus data dan QR yang sudah
>   dicetak tetap berlaku, jadi Vercel bisa dipakai operasional harian.
> - Tanpa Supabase, jalur Vercel ini cocok untuk: **mencoba online, demo
>   ke keluarga, dan uji QR dari HP beneran**; jalur produksi lainnya:
>   **VPS/Docker** (data persisten di volume — lihat `README.md` bagian
>   Deploy Opsi A).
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
   - Untuk data permanen, tambahkan juga `SUPABASE_URL` +
     `SUPABASE_SERVICE_ROLE_KEY` — langkah lengkapnya di bagian 5
     (bisa dilakukan setelah deploy pertama berhasil).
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
   → harus tampil `{"ok":true,"app":"PesenAja","mode":"sandbox","storage":"file"}`.
   Field `storage` menunjukkan mode penyimpanan aktif: `"file"` = data
   sementara di Vercel; `"supabase"` = permanen (lihat bagian 5).

Ingat batas di bagian atas panduan: TANPA Supabase, data di Vercel bisa
ter-reset. Aktifkan penyimpanan permanen di bagian berikut supaya
deployment Vercel ini aman untuk mencatat pesanan beneran sehari-hari.

---

## 5. Aktifkan penyimpanan permanen (Supabase) — v1.3.0, disarankan

Setelah langkah ini, data PesenAja di Vercel **tidak hilang lagi** saat
redeploy/restart: menu, meja + token QR, pesanan, pembayaran, dan PIN
karyawan tersimpan permanen di proyek Supabase `pesenaja` milikmu.
Total waktu ±5 menit, hanya sekali.

1. **Jalankan migration 008 (sekali saja):**
   - Buka https://supabase.com/dashboard → proyek **`pesenaja`** →
     **SQL Editor** → **New query**.
   - Buka file `supabase/migrations/008_app_state.sql` dari paket ini,
     salin SELURUH isinya ke SQL Editor, klik **Run**.
   - Berhasil bila muncul pesan sukses tanpa error (tabel `app_state`
     dibuat; isinya masih kosong, akan diisi server sendiri).
2. **Ambil dua nilai dari Supabase:**
   - Di dashboard proyek yang sama: **Settings → API**.
   - Catat **Project URL** (bentuknya `https://xxxxx.supabase.co`) dan
     **service_role key** (di bagian *Project API keys*, klik *Reveal*).
   - ⚠️ service_role key adalah kunci RAHASIA server — jangan kirim lewat
     chat, jangan taruh di GitHub/frontend. Langkah berikutnya
     memasukkannya langsung di halaman Vercel.
3. **Isi dua Environment Variables di Vercel:**
   - Buka https://vercel.com/dashboard → proyek PesenAja kamu →
     **Settings → Environment Variables** → **Add New**:
     - Name `SUPABASE_URL` — Value: Project URL dari langkah 2.
     - Name `SUPABASE_SERVICE_ROLE_KEY` — Value: service_role key dari
       langkah 2.
   - Lingkungan: centang **Production** (dan Preview bila kamu mau).
   - Klik **Save**.
4. **Redeploy** supaya variabel terbaca: tab **Deployments** → titik tiga
   pada deployment terakhir → **Redeploy**. (Atau push commit apa pun bila
   memakai GitHub.)
5. **Verifikasi:**
   - Buka `https://<domain-kamu>/api/health` → field `"storage"` harus
     bernilai **`"supabase"`**.
   - Masuk Admin (PIN `123456`), buka **Admin → Meja & QR**, catat token
     salah satu meja. Redeploy sekali lagi, lalu periksa: token meja
     **tidak berubah** dan data lama (pesanan/karyawan) masih ada.
   - Setelah verifikasi ini lolos, QR meja aman dicetak permanen.

> Bila `"storage"` masih `"file"`: periksa ejaan nama variabel (persis
> `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY`) dan pastikan kamu sudah
> Redeploy SETELAH menyimpan variabel. Bila aplikasi justru error setelah
> Supabase aktif, hampir pasti migration 008 belum dijalankan — pesan
> errornya menyebut tabel `app_state`; jalankan langkah 1.

---

## 6. Update / redeploy

- **Cara A (GitHub):** cukup `git push` — Vercel men-deploy ulang otomatis.
- **Cara B (CLI):** jalankan lagi `vercel --prod` dari folder `pesenaja/`.
- Bila penyimpanan permanen Supabase aktif (bagian 5): redeploy AMAN —
  data & token QR tidak berubah. Tanpa Supabase, setiap redeploy membuat
  data runtime di Vercel mulai lagi dari katalog awal (sesuai catatan
  filesystem sementara di atas).

---

## 7. Troubleshooting

| Gejala | Penyebab & cara mengatasi |
|---|---|
| Build gagal di Vercel | Cek log build di dashboard. Pastikan Root Directory menunjuk folder yang berisi `package.json` + `vercel.json` (folder `pesenaja/`), dan versi Node di **Settings → General → Node.js Version** adalah 18+ (disarankan 20/22). |
| Layar putih total, Console: `TypeError: 'ownKeys' on proxy: trap result did not include 'prototype'` | Itu bug paket **v1.1.0** (Proxy `FIELDS` bertarget function di `client/src/App.tsx`). Sudah diperbaiki di **v1.1.1**: ganti isi repo/folder deploy dengan paket v1.1.1, lalu redeploy (push ke GitHub / `vercel --prod`) dan hard-refresh browser (Ctrl+Shift+R). Deploy lama tidak sembuh sendiri. |
| Halaman tampil, tapi login PIN selalu gagal / data tidak muncul | API belum jalan. Buka `/api/health` di domain kamu: kalau bukan JSON `ok:true`, periksa `vercel.json` (rewrite `/api/(.*)` → `/api/index.js` harus ada) lalu redeploy. |
| `/api/health` tampil `404` | Function tidak ditemukan — biasanya Root Directory salah, atau file `api/index.js` tidak ikut ter-push/ter-deploy. |
| Data & pesanan hilang sendiri | Bila `/api/health` menunjukkan `"storage":"file"`, itu batas filesystem sementara Vercel (`/tmp`) — bukan bug. Aktifkan penyimpanan permanen Supabase (bagian 5) atau pindah ke VPS/Docker. Bila `"storage":"supabase"` tapi data tetap hilang, periksa apakah SUPABASE_URL menunjuk proyek yang benar. |
| Error menyebut tabel `app_state` | Migration 008 belum dijalankan di proyek Supabase. Jalankan `supabase/migrations/008_app_state.sql` di SQL Editor (bagian 5 langkah 1). |
| QR meja mengarah ke domain lama | Token QR tidak berubah, tapi QR yang **dicetak** berisi domain. Setelah ganti domain, cetak ulang QR dari **Admin → Meja & QR**. |
| QR dipindai cuma muncul nomor/token, bukan link web | Itu QR dari paket **≤ v1.1.1** (pola hiasan, bukan QR asli berisi link). Sudah diperbaiki di **v1.2.0**: ganti isi repo dengan paket v1.2.0, redeploy, buka Admin **dari domain final**, lalu unduh/cetak ulang semua QR meja dan uji pindai pakai kamera HP — hasil pindai harus berupa tautan `https://…`. |
| QR dipindai muncul link tapi hanya ada tombol "Salin teks", tidak bisa langsung dibuka | Itu QR **v1.2.0** (`https://…/#/pesan/…`): link ber-'#' dibaca sebagian pemindai (mis. bawaan Xiaomi/MIUI) sebagai teks biasa. Sudah diperbaiki di **v1.2.1** (URL path bersih `https://…/pesan/<token>`): update repo ke v1.2.1, redeploy, lalu unduh/cetak ulang semua QR meja dari Admin di domain final. |
| Mau domain sendiri (mis. `pesan.restokeluarga.id`) | Dashboard Vercel → **Settings → Domains** → tambahkan domain, lalu ikuti instruksi DNS dari Vercel sampai statusnya *Valid*. |

---

## 8. Ringkasan perbedaan jalur deploy

| Jalur | Data | Cocok untuk |
|---|---|---|
| **Vercel tanpa Supabase** | Sementara (`/tmp`, bisa reset) | Coba online, demo, uji QR di HP |
| **Vercel + Supabase** (bagian 5) | **Permanen** (tabel `app_state` di Supabase) | **Produksi restoran harian** tanpa urus server |
| **VPS + Docker** (`README.md` Opsi A) | Persisten (volume Docker) | **Produksi restoran harian** dengan server sendiri |
| **Skema PostgreSQL penuh** (folder `supabase/`, 001–007) | PostgreSQL per-tabel | Naik kelas: banyak perangkat / cabang |

Payment di semua jalur tetap **sandbox** sampai verifikasi gateway live
atas nama orang tua selesai.
