-- PesenAja — migration 003 (opsional, cara cepat): aktifkan Realtime untuk tabel operasional.
-- Jalankan di SQL Editor. Jika sebuah tabel sudah masuk publication, barisnya akan error
-- "already member" — abaikan baris itu, lanjutkan yang lain (jalankan satu-satu bila perlu).
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.dining_sessions;
alter publication supabase_realtime add table public.tables;
alter publication supabase_realtime add table public.payments;
alter publication supabase_realtime add table public.notifications;
