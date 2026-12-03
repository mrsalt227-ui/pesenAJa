-- PesenAja — migration 002: GRANT privileges untuk Data API (PostgREST)
-- RLS tetap menjadi pengaman baris; GRANT ini hanya membuka akses level tabel
-- untuk role anon / authenticated / service_role sesuai kebutuhan.
-- Jalankan di SQL Editor setelah 001_init.sql. Aman dijalankan ulang.

grant usage on schema public to anon, authenticated, service_role;

-- Baca publik (menu pelanggan via QR): hanya tabel etalase
grant select on public.restaurants, public.categories, public.products,
  public.product_variants, public.product_addons
  to anon, authenticated;

-- Operasional: staf yang login (authenticated). Akses baris tetap dibatasi RLS.
grant select, insert, update, delete on public.profiles, public.restaurant_members,
  public.tables, public.dining_sessions, public.orders, public.order_items,
  public.order_item_addons, public.order_status_history, public.payments,
  public.payment_events, public.receipts, public.restaurant_settings,
  public.discounts, public.notifications, public.audit_logs,
  public.roles, public.permissions, public.role_permissions
  to authenticated;

-- Menu & master data: tulis hanya authenticated (RLS/policy server-side membatasi per restoran)
grant insert, update, delete on public.restaurants, public.categories, public.products,
  public.product_variants, public.product_addons
  to authenticated;

-- Server-side (service_role): akses penuh, melewati RLS secara desain Supabase,
-- hanya dipakai dari backend, TIDAK PERNAH di frontend.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
