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

## Cara pakai
1. Buka Dashboard Supabase proyek `pesenaja` → SQL Editor.
2. Jalankan file berurutan 001 → 007 (lewati yang sudah pernah dijalankan).
3. Pastikan bucket Storage `product-images` ada (public read).
4. Salin Project URL + anon key + service role key ke `.env` di server saja
   (service role key TIDAK BOLEH masuk frontend / repo publik).

## Hubungannya dengan server bawaan paket ini
Server bawaan (`server/`) berjalan mandiri memakai file data lokal
(`data/db.json`) supaya paket ini langsung bisa dijalankan & diuji tanpa
setup apa pun — logika bisnisnya sama persis (validasi token QR, hitung
ulang harga/pajak/service di server, transisi status, pembayaran sandbox).
Migration di folder ini adalah jalur upgrade-nya bila nanti backend mau
dipindah penuh ke PostgreSQL/Supabase: tabel & aturannya sudah setara,
tinggal ganti lapisan penyimpanan di `server/db.mjs` dengan klien Supabase.
