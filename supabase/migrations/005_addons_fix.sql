-- PesenAja — 005: perbaikan add-on Nasi Goreng Spesial (belum masuk saat seed 004).
-- Aman dijalankan ulang.
insert into public.product_addons (product_id, name, price)
select p.id, 'Telur Mata Sapi', 3000
from public.products p
where p.name = 'Nasi Goreng Spesial'
  and not exists (select 1 from public.product_addons a where a.product_id = p.id and a.name = 'Telur Mata Sapi');

insert into public.product_addons (product_id, name, price)
select p.id, 'Kerupuk Tambahan', 1000
from public.products p
where p.name = 'Nasi Goreng Spesial'
  and not exists (select 1 from public.product_addons a where a.product_id = p.id and a.name = 'Kerupuk Tambahan');
