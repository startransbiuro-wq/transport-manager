-- KSeF: automatyczne pobieranie nowych faktur zakupowych CO GODZINĘ + dociąganie reszty co minutę (r313)
-- Harmonogram odpala funkcję co minutę, ale funkcja sama pilnuje rytmu: pełna synchronizacja najwyżej raz na ~godzinę;
-- jeżeli po partii (max 14 faktur) została reszta, kolejna partia idzie po ok. minucie — aż do pobrania wszystkiego.
-- Uruchom raz w Supabase › SQL Editor (projekt STAR TRANS). Wymaga rozszerzeń pg_cron i pg_net (poniżej włączane).
-- Klucz poniżej to publiczny klucz "anon" z aplikacji (nie tajny; tokenu KSeF tu nie ma — jest tylko w sekretach funkcji).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('ksef-sync') where exists (select 1 from cron.job where jobname = 'ksef-sync');
select cron.schedule('ksef-sync', '* * * * *', $$
  select net.http_post(
    url := 'https://kykwfzjpkhrmsiovxlae.supabase.co/functions/v1/smart-function',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5a3dmempwa2hybXNpb3Z4bGFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2OTY1NzMsImV4cCI6MjA5NzI3MjU3M30.tlFy0eMAS5g-XHFeugYGKyAPl-qhlotGyX_DXLCRcpc'),
    body := '{"auto":true}'::jsonb);
$$);
-- Sprawdzenie: select * from cron.job;   |   historia: select * from cron.job_run_details order by start_time desc limit 10;
-- Wyłączenie: select cron.unschedule('ksef-sync');
