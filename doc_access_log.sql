-- Rejestr otwarć dokumentów pracowników przez spedytora (r218). Uruchom w Supabase > SQL Editor projektu STAR-TRANS.
create table if not exists public.doc_access_log (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.doc_access_log enable row level security;
create policy "anon insert" on public.doc_access_log for insert to anon with check (true);
create policy "anon select" on public.doc_access_log for select to anon using (true);
