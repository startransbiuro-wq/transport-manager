-- Wspólne faktury zakupowe (r272): jedna lista dla aplikacji Transport i Obrót pojemników.
-- Uruchom w Supabase > SQL Editor projektu STAR-TRANS (bazy transportowej). Bezpieczne do ponownego uruchomienia.
create table if not exists public.shared_invoices (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.shared_invoices enable row level security;
drop policy if exists "anon all shared_invoices" on public.shared_invoices;
create policy "anon all shared_invoices" on public.shared_invoices for all to anon using (true) with check (true);
create index if not exists shared_invoices_created_idx on public.shared_invoices (created_at);
