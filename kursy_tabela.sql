-- Kursy kierowców (r256): punkty trasy, statusy, zdjęcia CMR/towaru.
-- Uruchom w Supabase > SQL Editor projektu STAR-TRANS. Zdjęcia trafiają do istniejącego bucketu msg-files (katalog course/).
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.courses enable row level security;
create policy "anon all courses" on public.courses for all to anon using (true) with check (true);
