-- PesenAja — 006: sisipkan add-on secara langsung (VALUES).
-- Jika produk tidak ditemukan, query ini ERROR secara terlihat (product_id NOT NULL),
-- bukan sukses diam-diam. Jalankan di SQL Editor query baru.
insert into public.product_addons (product_id, name, price) values
  ((select id from public.products where name = 'Nasi Goreng Spesial' limit 1), 'Telur Mata Sapi', 3000),
  ((select id from public.products where name = 'Nasi Goreng Spesial' limit 1), 'Kerupuk Tambahan', 1000);
