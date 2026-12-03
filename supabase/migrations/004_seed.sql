-- PesenAja — 004_seed: data awal restoran, kategori, menu, meja, role, settings.
-- Harga menu mengikuti PNG referensi. Aman dijalankan ulang (tidak menduplikasi).

-- Roles
insert into public.roles (key, name) values
  ('customer','Customer'),('waiter','Waiter'),('kitchen','Kitchen'),
  ('cashier','Cashier'),('admin','Admin'),('owner','Owner')
on conflict (key) do nothing;

-- Restaurant (dari referensi: "Restoran PesenAja")
insert into public.restaurants (name, slug, is_open, currency)
values ('PesenAja', 'pesenaja', true, 'IDR')
on conflict (slug) do nothing;

-- Settings: pajak 11% + service charge 5% (sesuai PNG)
insert into public.restaurant_settings (restaurant_id, tax_percent, service_percent)
select id, 11, 5 from public.restaurants where slug = 'pesenaja'
on conflict (restaurant_id) do update set tax_percent = 11, service_percent = 5;

-- Categories (dari PNG: Makanan, Minuman, Dessert, Snack)
insert into public.categories (restaurant_id, name, sort_order)
select r.id, v.name, v.ord from public.restaurants r
join (values ('Makanan',1),('Minuman',2),('Dessert',3),('Snack',4)) as v(name, ord) on true
where r.slug = 'pesenaja'
  and not exists (select 1 from public.categories c where c.restaurant_id = r.id and c.name = v.name);

-- Products — harga persis PNG referensi bila tercantum di sana.
insert into public.products (restaurant_id, category_id, name, description, price, is_popular)
select r.id, c.id, v.name, v.descr, v.price, v.pop
from public.restaurants r
join (values
  ('Makanan','Nasi Goreng Spesial','Nasi goreng dengan telur, ayam, dan kerupuk',35000,true),
  ('Makanan','Ayam Bakar Madu','Ayam bakar dengan olesan madu',42000,true),
  ('Makanan','Mie Ayam','Mie ayam dengan topping ayam dan sayur',30000,true),
  ('Makanan','Soto Ayam','Soto ayam kuah hangat dengan nasi',32000,false),
  ('Makanan','Ayam Geprek','Ayam geprek sambal pedas',28000,false),
  ('Makanan','Rendang Sapi','Rendang sapi empuk dengan nasi putih',45000,false),
  ('Makanan','Capcay','Capcay sayur dengan nasi putih',30000,false),
  ('Minuman','Es Teh Manis','Teh manis dingin',8000,true),
  ('Minuman','Es Jeruk','Jeruk peras dingin',10000,false)
) as v(cat, name, descr, price, pop) on true
join public.categories c on c.restaurant_id = r.id and c.name = v.cat
where r.slug = 'pesenaja'
  and not exists (select 1 from public.products p where p.restaurant_id = r.id and p.name = v.name);

-- Add-ons Nasi Goreng Spesial (dari layar detail produk di PNG)
insert into public.product_addons (product_id, name, price)
select p.id, v.name, v.price from public.products p
join public.restaurants r on r.id = p.restaurant_id and r.slug = 'pesenaja'
join (values ('Telur Mata Sapi',3000),('Kerupuk Tambahan',1000)) as v(name, price) on true
where p.name = 'Nasi Goreng Spesial'
  and not exists (select 1 from public.product_addons a where a.product_id = p.id and a.name = v.name);

-- Tables: Meja 1-12 (kapasitas bergantian 2/4/6), token QR acak otomatis dari skema
insert into public.tables (restaurant_id, label, capacity, status)
select r.id, v.label, v.cap, 'available' from public.restaurants r
join (values ('1',2),('2',4),('3',2),('4',4),('5',4),('6',2),('7',4),('8',6),('9',2),('10',4),('11',4),('12',6)) as v(label, cap) on true
where r.slug = 'pesenaja'
on conflict (restaurant_id, label) do nothing;
