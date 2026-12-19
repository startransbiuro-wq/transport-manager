-- Regulaminy kierowców (r234) + usuwanie wiadomości w komunikatorze przez admina (r237).
-- Uruchom w Supabase > SQL Editor projektu STAR-TRANS.
create table if not exists public.regulations (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists public.reg_acceptances (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.regulations enable row level security;
alter table public.reg_acceptances enable row level security;
create policy "anon all regulations" on public.regulations for all to anon using (true) with check (true);
create policy "anon read acceptances" on public.reg_acceptances for select to anon using (true);
create policy "anon insert acceptances" on public.reg_acceptances for insert to anon with check (true);
-- admin usuwa wiadomości w komunikatorze (bez tego przycisk kosza pokaże błąd)
create policy "anon delete msg_messages" on public.msg_messages for delete to anon using (true);
