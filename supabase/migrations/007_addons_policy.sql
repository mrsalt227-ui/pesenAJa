-- PesenAja — 007: akar masalah add-on tidak terbaca API adalah belum adanya
-- RLS policy SELECT untuk product_addons & product_variants (RLS aktif di proyek ini).
-- File ini: (1) pastikan 2 add-on ada, (2) hapus duplikat bila ada, (3) buat policy baca publik.
-- Aman dijalankan ulang. Jalankan di SQL Editor query baru.

insert into public.product_addons (product_id, name, price)
select p.id, 'Telur Mata Sapi', 3000 from public.products p
where p.name = 'Nasi Goreng Spesial'
  and not exists (select 1 from public.product_addons a where a.product_id = p.id and a.name = 'Telur Mata Sapi');

insert into public.product_addons (product_id, name, price)
select p.id, 'Kerupuk Tambahan', 1000 from public.products p
where p.name = 'Nasi Goreng Spesial'
  and not exists (select 1 from public.product_addons a where a.product_id = p.id and a.name = 'Kerupuk Tambahan');

-- Hapus duplikat (sisakan satu baris per produk+nama add-on)
delete from public.product_addons
where ctid not in (
  select min(ctid) from public.product_addons group by product_id, name
);

-- Policy baca untuk etalase publik (sama seperti products/categories)
alter table public.product_addons enable row level security;
alter table public.product_variants enable row level security;
drop policy if exists "addons_read" on public.product_addons;
create policy "addons_read" on public.product_addons for select using (true);
drop policy if exists "variants_read" on public.product_variants;
create policy "variants_read" on public.product_variants for select using (true);
