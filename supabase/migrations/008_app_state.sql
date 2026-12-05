-- PesenAja — migration 008: tabel state aplikasi untuk PENYIMPANAN PERMANEN
-- server standalone (v1.3.0).
--
-- Latar: server PesenAja (server/db.mjs) menyimpan seluruh state aplikasi
-- sebagai satu dokumen JSON. Di Vercel dokumen itu jatuh ke /tmp yang
-- sementara — hilang setiap restart/redeploy (token QR berubah, pesanan
-- hilang). Sejak v1.3.0, bila env SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
-- terisi di server, dokumen itu disimpan di tabel ini lewat PostgREST API
-- dengan service role key — permanen, tidak ikut hilang saat redeploy.
--
-- Jalankan SEKALI di Dashboard Supabase proyek "pesenaja" → SQL Editor.
-- Aman dijalankan ulang (idempotent).
--
-- Keamanan: RLS aktif TANPA policy untuk anon/authenticated — artinya
-- kunci publik (anon key) TIDAK bisa membaca/menulis tabel ini sama
-- sekali. Hanya service role key (yang hanya ada di server, tidak pernah
-- di frontend) yang bisa mengaksesnya, sesuai desain Supabase.

create table if not exists public.app_state (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

-- Cabut akses Data API untuk peran publik; service_role tetap full access
-- (melewati RLS secara desain) — sama seperti pola migration 002.
revoke all on public.app_state from anon, authenticated;
grant all on public.app_state to service_role;
