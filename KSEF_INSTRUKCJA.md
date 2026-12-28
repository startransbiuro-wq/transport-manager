# KSeF → Faktury wspólne — uruchomienie (r299)

Co to robi: funkcja w Supabase loguje się do KSeF Waszym tokenem (tylko odczyt), pobiera **faktury zakupowe**
(te, na których Wasza firma jest nabywcą) i dopisuje nowe do listy „Faktury wspólne” jako **nieprzypisane**
(potem klikacie Transport / DRÓB jak dotąd). Duplikaty są pomijane (po numerze KSeF albo numerze faktury + sprzedawcy),
a faktury wgrane wcześniej z CSV dostają brakujące dane (pozycje, numer KSeF, termin, konto).
Aplikacja mamy („Obrót pojemników”) czyta tę samą listę, więc nowe faktury zobaczy sama — nic w niej nie zmieniamy.

## 1. Token KSeF (robi właściciel firmy / osoba z uprawnieniami w KSeF)
1. Wejdź do Aplikacji Podatnika KSeF (ap.ksef.mf.gov.pl), zaloguj się w kontekście firmy (Profil Zaufany / certyfikat).
2. Zakładka z tokenami (Tokeny KSeF) → wygeneruj nowy token. Nadaj **tylko uprawnienie do przeglądania/odczytu faktur**
   (nie „wystawianie”). Nazwa np. „Transport Manager”.
3. Skopiuj token (pokazuje się jednorazowo). **Nie wklejaj go nigdzie poza krokiem 3 poniżej** (ani do czatu, ani do repozytorium).
4. Token jest przypisany do jednego NIP-u. Jeśli faktury DRÓB mają inny NIP niż STAR-TRANS — wygeneruj osobny token dla każdego NIP-u.

## 2. Supabase (projekt STAR-TRANS, baza transportowa)
1. **SQL Editor** → wklej i uruchom plik `ksef_sync.sql` (tabela `ksef_state` — tylko kursor i status; tokenu tam nie ma).
2. **Edge Functions → Create a new function** (Via Editor), nazwa dokładnie: `ksef-sync`.
   Wklej całą zawartość `supabase/functions/ksef-sync/index.ts` → **Deploy**. Zostaw włączone „Verify JWT”.
3. **Edge Functions → Secrets** → dodaj:
   - `KSEF_ACCOUNTS` = `[{"nip":"NIP-STAR-TRANS","token":"TOKEN","label":"STAR-TRANS"}]`
     (przy drugim NIP-ie dopisz kolejny obiekt po przecinku, np. `,{"nip":"NIP-DROB","token":"TOKEN2","label":"DRÓB"}`)
   - `KSEF_ENV` = `PROD` (domyślne; `TEST`/`DEMO` tylko do prób na danych testowych MF)
   - (opcjonalnie, przed pierwszym uruchomieniem) `KSEF_START_DAYS` = `60` — ile dni wstecz pobrać za pierwszym razem (domyślnie 14).

## 3. Użycie
- **Co godzinę, samo (r302):** uruchom raz plik `ksef_cron.sql` w SQL Editorze — pobiera nowe faktury zakupowe o :07 każdej godziny (kursor, bez klikania). Ręczny przycisk działa dalej; przy wybranym miesiącu sam wznawia kolejne partie co ~minutę, aż zabraknie faktur (przycisk „Zatrzymaj” przerywa).
- **Wybór miesiąca (r301):** przycisk „Pobierz z KSeF (RRRR-MM)” pobiera faktury zakupowe *wystawione* w miesiącu wybranym strzałkami na liście (domyślnie bieżący; poprzedni — strzałka wstecz). Kolejne kliknięcia dobierają resztę (limit 14 na uruchomienie). Tryb miesiąca nie rusza kursora automatycznego pobierania.
- W aplikacji: **Faktury wspólne → „Pobierz z KSeF”**. Pod nagłówkiem jest status ostatniej synchronizacji (data, ile dodano, ewentualny błąd).
- Przy wejściu na tę zakładkę aplikacja sama odświeża dane z KSeF, jeśli ostatnia synchronizacja jest starsza niż 10 minut.
- **Całkiem automatycznie (bez otwierania aplikacji):** w `ksef_sync.sql` jest zakomentowany blok `cron.schedule` (co 30 min) —
  włącz rozszerzenia pg_cron i pg_net, wklej klucz anon (ten z aplikacji) i uruchom ten blok.

## 4. Limity i uwagi
- KSeF ogranicza liczbę pobrań pojedynczych faktur (rzędu kilkunastu na minutę). Funkcja pobiera **maks. 14 faktur na jedno uruchomienie**
  (`KSEF_MAX_XML`); jeśli czeka więcej, status pokaże „jeszcze N do pobrania” — kolejne uruchomienie (przycisk albo cron) pobierze resztę.
- Kursor pobierania jest w tabeli `ksef_state` (wiersz `cursor:<NIP>`). Żeby pobrać coś starszego, usuń ten wiersz i ustaw `KSEF_START_DAYS`.
- Faktury, które usuniesz ze wspólnej listy, nie wrócą same (kursor idzie do przodu), ale ponowne pobranie ręcznie tej samej faktury
  (CSV/XML) znów ją doda.
- Token wygasa/odwoła się w portalu KSeF → status w aplikacji pokaże błąd logowania (HTTP 401). Wystarczy wygenerować nowy token i podmienić sekret.


## Dociąganie reszty (r313)
Harmonogram z `ksef_cron.sql` działa co minutę, ale funkcja pobiera pełną partię najwyżej raz na ~godzinę. Jeśli po partii (max 14 faktur) zostały niepobrane, kolejna partia idzie po ok. minucie, aż do pobrania wszystkiego. Po zmianie wklej nową wersję funkcji `smart-function` i uruchom ponownie `ksef_cron.sql`.
