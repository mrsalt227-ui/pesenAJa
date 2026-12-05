-- PesenAja — migration 009: HPP produk, label menu, dan ulasan pelanggan
-- (v1.4.0, skema relasional Supabase — paritas dengan fitur server standalone).
--
-- Catatan: runtime standalone v1.4.0 menyimpan costPrice, tags, dan
-- reviews di dalam dokumen state (file db.json / tabel app_state dari
-- migration 008), jadi migration ini TIDAK wajib untuk mode app_state.
-- Jalankan bila kamu memakai / menyiapkan jalur PostgreSQL per-tabel
-- (001–007) supaya skemanya tetap setara. Aman dijalankan ulang.

-- HPP / biaya modal per porsi + label menu pada produk
alter table public.products
  add column if not exists cost_price numeric(12,2) not null default 0 check (cost_price >= 0),
  add column if not exists tags text[] not null default '{}'::text[];

-- Snapshot HPP pada baris item pesanan (untuk laporan laba kotor historis —
-- laba tidak berubah walau HPP produk diubah belakangan)
alter table public.order_items
  add column if not exists unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0);

-- Ulasan pelanggan setelah bayar: 1 ulasan per pesanan, rating 1–5
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  table_id uuid references public.tables(id) on delete set null,
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  guest_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_reviews_created on public.reviews(created_at desc);

alter table public.reviews enable row level security;
-- Tanpa policy publik: ulasan hanya ditulis & dibaca lewat server
-- (service role) yang memvalidasi token QR + status lunas pesanan.
revoke all on public.reviews from anon, authenticated;
grant all on public.reviews to service_role;
