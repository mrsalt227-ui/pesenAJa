# Backend Supabase / PostgreSQL — PesenAja

Folder ini berisi skema database PostgreSQL lengkap untuk proyek Supabase
milikmu (proyek `pesenaja`), sama seperti yang sudah dijalankan sebelumnya:

| File | Isi |
|---|---|
| `migrations/001_init.sql` | Skema lengkap: restaurants, profiles, roles, permissions, categories, products, product_variants, product_addons, tables, dining_sessions, orders, order_items, order_item_addons, order_status_history, payments, payment_events, discounts, restaurant_settings, notifications, receipts, audit_logs + RLS dasar |
| `migrations/002_grants.sql` | Hak akses (grants) tabel untuk role API Supabase |
| `migrations/003_realtime.sql` | Mengaktifkan Realtime untuk orders, dining_sessions, tables, payments, notifications |
| `migrations/004_seed.sql` | Data awal: restoran PesenAja, 4 kategori, 9 produk sesuai referensi, add-on Nasi Goreng Spesial, Meja 1–12, pajak 11% / service 5% |
| `migrations/005_addons_fix.sql` | Perbaikan data add-on |
| `migrations/006_addons_values.sql` | Nilai add-on: Telur Mata Sapi Rp 3.000, Kerupuk Tambahan Rp 1.000 |
| `migrations/007_addons_policy.sql` | Policy SELECT untuk product_addons agar terbaca API |
| `migrations/008_app_state.sql` | **(v1.3.0)** Tabel `app_state` — penyimpanan permanen state server standalone (satu dokumen JSON, hanya bisa diakses service role). Wajib dijalankan sekali bila mau mengaktifkan mode Supabase di `server/db.mjs` |
| `migrations/009_product_cost_tags_reviews.sql` | **(v1.4.0)** Paritas skema relasional: kolom `cost_price` (HPP) + `tags` (label menu) di products, `unit_cost` di order_items, dan tabel `reviews` (rating 1–5, unik per pesanan). TIDAK wajib untuk mode `app_state` — runtime v1.4.0 menyimpan field-field itu di dalam dokumen state |

## Cara pakai
1. Buka Dashboard Supabase proyek `pesenaja` → SQL Editor.
2. Jalankan file berurutan 001 → 009 (lewati yang sudah pernah dijalankan).
   **008 wajib** bila mau mengaktifkan penyimpanan permanen di bawah.
3. Pastikan bucket Storage `product-images` ada (public read).
4. Salin Project URL + service role key ke `.env` di server saja
   (service role key TIDAK BOLEH masuk frontend / repo publik).

## Penyimpanan permanen server (v1.3.0) — tabel `app_state`
Sejak v1.3.0 server bawaan (`server/db.mjs`) punya **mode Supabase**: bila
env `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` terisi, seluruh state
aplikasi (menu, meja + token QR, sesi, pesanan, pembayaran, karyawan,
panggilan pelayan) disimpan sebagai satu dokumen JSON di baris
`app_state` id `pesenaja-main`, diakses lewat PostgREST dengan service
role key. Efeknya: data **tidak hilang** saat server/Vercel restart atau
redeploy — QR yang sudah dicetak tetap berlaku. Tanpa env itu, server
kembali ke mode file lokal `data/db.json` seperti sebelumnya.
Tabel `app_state` memakai RLS tanpa policy publik: anon key tidak bisa
menyentuhnya sama sekali; hanya service role (server) yang bisa.

## Hubungannya dengan server bawaan paket ini
Server bawaan (`server/`) berjalan mandiri memakai file data lokal
(`data/db.json`) supaya paket ini langsung bisa dijalankan & diuji tanpa
setup apa pun — logika bisnisnya sama persis (validasi token QR, hitung
ulang harga/pajak/service di server, transisi status, pembayaran sandbox).
Mode Supabase di atas menyimpan dokumen state yang sama ke PostgreSQL;
skema relasional lengkap (001–009) tetap tersedia sebagai jalur upgrade
bila nanti backend mau dipindah penuh per-tabel ke PostgreSQL.
