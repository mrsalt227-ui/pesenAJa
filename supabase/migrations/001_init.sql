-- PesenAja — Supabase / PostgreSQL migration 001_init
-- Jalankan di Supabase SQL Editor atau `supabase db push`. Idempotent sebisa mungkin.
create extension if not exists "pgcrypto";

-- ============ Core / Identity ============
create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  address text, phone text, logo_url text, banner_url text,
  open_time time, close_time time, is_open boolean not null default true,
  currency text not null default 'IDR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  key text unique not null check (key in ('customer','waiter','kitchen','cashier','admin','owner')),
  name text not null
);
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text unique not null, description text
);
create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null, phone text, avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id),
  unique (restaurant_id, profile_id)
);

-- ============ Menu ============
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null, sort_order int not null default 0, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null, description text, price numeric(12,2) not null check (price >= 0),
  image_url text, is_available boolean not null default true, is_active boolean not null default true,
  is_popular boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_products_resto_cat on public.products(restaurant_id, category_id);
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null, price_delta numeric(12,2) not null default 0
);
create table if not exists public.product_addons (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null, price numeric(12,2) not null check (price >= 0)
);

-- ============ Tables & Sessions ============
create table if not exists public.tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  label text not null, capacity int not null default 2 check (capacity > 0),
  qr_token text unique not null default encode(gen_random_bytes(18),'hex'),
  status text not null default 'available' check (status in ('available','occupied','reserved','inactive')),
  unique (restaurant_id, label)
);
-- `tables` adalah keyword sensitif di beberapa tool; di Postgres aman sebagai nama tabel quoted bila perlu.
create table if not exists public.dining_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.tables(id),
  status text not null default 'active' check (status in ('active','bill_requested','closed','cancelled')),
  opened_at timestamptz not null default now(), closed_at timestamptz
);
create index if not exists idx_sessions_table_active on public.dining_sessions(table_id, status);

-- ============ Orders ============
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  session_id uuid references public.dining_sessions(id),
  table_id uuid references public.tables(id),
  source text not null default 'qr' check (source in ('qr','waiter','cashier')),
  order_type text not null default 'dine_in' check (order_type in ('dine_in','takeaway')),
  status text not null default 'new' check (status in ('new','accepted','preparing','ready','picked_up','served','cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','pending','paid','failed','refunded')),
  subtotal numeric(12,2) not null default 0, discount numeric(12,2) not null default 0,
  tax_amount numeric(12,2) not null default 0, service_amount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  note text, cancel_reason text,
  claimed_by uuid references public.profiles(id),
  idempotency_key text unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_orders_resto_status on public.orders(restaurant_id, status, created_at desc);
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id),
  product_name text not null, unit_price numeric(12,2) not null,
  variant_name text, qty int not null check (qty > 0), note text,
  line_total numeric(12,2) not null
);
create table if not exists public.order_item_addons (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  addon_name text not null, price numeric(12,2) not null, qty int not null default 1
);
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text, to_status text not null,
  actor_id uuid references public.profiles(id), actor_role text, reason text,
  created_at timestamptz not null default now()
);

-- ============ Payments ============
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id),
  session_id uuid references public.dining_sessions(id),
  method text not null check (method in ('cash','qris','ewallet','card')),
  gateway text, gateway_ref text unique,
  amount numeric(12,2) not null,
  status text not null default 'pending' check (status in ('pending','success','failed','expired','refunded')),
  idempotency_key text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  event_type text not null, payload jsonb, signature_valid boolean,
  created_at timestamptz not null default now(),
  unique (payment_id, event_type, created_at)
);
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  receipt_no text unique not null, content jsonb not null,
  created_at timestamptz not null default now()
);

-- ============ Settings / Ops ============
create table if not exists public.restaurant_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  tax_percent numeric(5,2) not null default 11,
  service_percent numeric(5,2) not null default 5,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.discounts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null, percent numeric(5,2), amount numeric(12,2), is_active boolean not null default true
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  target_role text, target_profile uuid references public.profiles(id),
  type text not null, title text not null, body text, ref_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id),
  actor_id uuid references public.profiles(id),
  action text not null, entity text, entity_id uuid, meta jsonb,
  created_at timestamptz not null default now()
);

-- ============ RLS ============
alter table public.restaurants enable row level security;
alter table public.profiles enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.tables enable row level security;
alter table public.dining_sessions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Menu & restoran: boleh dibaca publik (untuk QR customer), tulis hanya member restoran tsb.
drop policy if exists "menu_read" on public.products;
create policy "menu_read" on public.products for select using (is_active = true);
drop policy if exists "categories_read" on public.categories;
create policy "categories_read" on public.categories for select using (true);
drop policy if exists "restaurants_read" on public.restaurants;
create policy "restaurants_read" on public.restaurants for select using (true);
-- Profil: hanya pemiliknya.
drop policy if exists "profiles_self" on public.profiles;
create policy "profiles_self" on public.profiles for select using (auth.uid() = id);
-- Orders/payments/dst: akses operasional WAJIB lewat server-side functions / service role
-- yang memvalidasi role & restaurant_id dari restaurant_members. Jangan buka policy
-- tulis langsung dari client untuk tabel-tabel ini.
-- Realtime: aktifkan publication untuk tabel operasional di Supabase Dashboard:
-- orders, dining_sessions, tables, payments, notifications.
