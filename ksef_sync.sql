-- KSeF → Faktury wspólne (r299). Uruchom w Supabase > SQL Editor projektu STAR-TRANS (baza transportowa).
-- Bezpieczne do ponownego uruchomienia.
-- Tabela stanu synchronizacji: kursor pobierania per NIP oraz status ostatniego uruchomienia (do podglądu w aplikacji).
-- Zapisuje wyłącznie funkcja (klucz service_role); aplikacja może tylko czytać status. TOKENU KSeF TU NIE MA — jest w sekretach funkcji.
create table if not exists public.ksef_state (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.ksef_state enable row level security;
drop policy if exists "anon read ksef_status" on public.ksef_state;
create policy "anon read ksef_status" on public.ksef_state for select to anon using (id = 'status');

-- (opcjonalnie) automatyczne uruchamianie co 30 minut — wymaga rozszerzeń pg_cron i pg_net
-- (Supabase › Database › Extensions). Odkomentuj i uruchom po wdrożeniu funkcji:
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select cron.schedule('ksef-sync', '*/30 * * * *', $$
--   select net.http_post(
--     url := 'https://kykwfzjpkhrmsiovxlae.supabase.co/functions/v1/smart-function',
--     headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <TU WKLEJ KLUCZ ANON Z APLIKACJI>'),
--     body := '{}'::jsonb);
-- $$);
-- Wyłączenie: select cron.unschedule('ksef-sync');
