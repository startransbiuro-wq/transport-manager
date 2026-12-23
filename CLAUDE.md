# Zasady projektu (STAR-TRANS Transport Manager)

## STAŁA ZASADA — konto SPEDYTORA
Konto/link spedytora (stanowisko `spedytor`, preset "Ustaw jako spedytora", `?spedytor=TOKEN`, flaga `spedLimited`)
**NIGDY nie może widzieć zysków z pojedynczego zlecenia ani zysków łącznych** — ani w obecnych, ani w żadnych
przyszłych funkcjach (zlecenia, faktury, raporty, dashboard, finanse, eksporty). Dotyczy też kosztów/marż/sum
z których zysk można wyliczyć. Każda nowa funkcja dostępna dla spedytora musi to respektować.

Spedytor widzi w module Zlecenia tylko: listę zleceń (`OrdersListLimited`: kwoty tylko Fracht i Nadpłata — bez kosztów, zysków i sum), podgląd faktury (`Invoices previewOnly`),
datę doręczenia dokumentów z faktury (`delivery_date`, pomarańczowa kropka; tylko odczyt), podgląd 1. strony PDF zlecenia, kolumny Nadpłata (tylko kwoty nadpłat — nigdy zyski) i Uwagi (wyłącznie ręcznie wpisane `manual_notes`, bez uwag z PDF), bez kontrahenta, przycisk "Dodaj zlecenie" (PDF) na liście i nadpłaty (r289, decyzja właściciela: spedytor może wpisać/zmienić nadpłatę własnego zlecenia w oknie „Edytuj” — zapis jako różnica w `tm_overpayments`, jak u admina; zakładka Nadpłaty nadal tylko podgląd; nigdy zyski).

**Decyzja właściciela (2026-12-19):** w rozwiniętym wierszu listy zleceń spedytor widzi też ręczne pola kosztowe (przebieg, hotel, autostrady, parking, dodatek do paliwa, inne) — świadoma zgoda. Nadal NIE wolno pokazywać wyliczonego zysku, marży ani żadnych sum/zestawień.

## Spedytor a dokumenty pracowników (r218)
Reguły w `DA_RULES` (index.html): IMI, świadectwo, karta kierowcy, dane podstawowe — bez ograniczeń; prawo jazdy i paszport/dowód — otwarcie z automatu, ale rejestrowane w tabeli `doc_access_log` (admin widzi historię w oknie kierowcy); umowy i urząd pracy — tylko informacja że są; zasady pobytu — dane tak, plik tylko gdy admin zaznaczy `sped_access.residence`; inne dokumenty — tylko gdy `sped_access.docs`; status — bez stawki i notatek. Gdy rejestr się nie zapisze, dostęp jest wstrzymany.

Spedytor nie widzi zakładki Kadry (moduł `kadry` zostaje w jego uprawnieniach tylko do rozpoznania konta). Karty i dokumenty kierowców otwiera w Pojazdach: klik w imię kierowcy na kafelku pojazdu lub przycisk „Kierowcy bez wyjazdu”. W Pojazdach nie dodaje pojazdów i nie edytuje przebiegu.

Spedytor ma moduł Naprawy (`repairs`, dodawany automatycznie kontom spedytora): dodane przez niego naprawy dostają `added_by_sped` (imię i nazwisko, plakietka „Dodane przez spedytora”); edytować/usuwać może tylko własne; bez sum netto/brutto.

Regulaminy kierowców (moduł `regulations`, tabele `regulations` i `reg_acceptances`, SQL: regulaminy_tabele.sql): admin i spedytor tworzą i publikują; kierowca w linku akceptuje (checkbox + przycisk), tekst tłumaczony na RU/UK (przy publikacji zapisywany w `translations`, inaczej tłumaczony na żywo przez msgTranslate). Zmiana opublikowanej treści podnosi wersję `v` i wymaga ponownej akceptacji. Ukrywanie kierowców = wpisy `type:'hide'` w `reg_acceptances` (wspólne dla admina i spedytora). Spedytor ma też „Planer załadunku” (moduł `dispatch`, tylko LoadPlanner, bez Planu tras).

Kursy kierowców (r257, WBUDOWANE W CZAT — komunikator `StarMessenger`, bez nowej tabeli i bez osobnej zakładki): spedytor/admin przyciskiem 📋 w oknie rozmowy wysyła kurs z punktami (załadunek/rozładunek, adres, data, okno godzin, uwagi). Kurs to zwykłe wiadomości `msg_messages` z polem `meta`: karta `{cid,course:{ref,rev,points}}`, zmiana stanu `{cid,cev:{pid,ev}}` (enroute/arrived/working/done/end), zdjęcie `{cid,cph:{pid,kind:cmr|cargo}}`. Stan liczy `crsBuild` z tych wiadomości; nad czatem jest przypięty `CoursePanel` (kierowca: cała trasa, „Nawiguj” tylko do bieżącego punktu, statusy, zdjęcia CMR/towaru, „Zakończ punkt”; spedytor: podgląd na żywo, miniatury zdjęć, „Zmień trasę” → nowa karta rev+1, „Zakończ kurs”). Brak kwot i zysków. Czas/km/przyjazd do bieżącego punktu (r259): `cfg.eta` z `MessengerHostDispatcher` (`crsEta`: pozycja pojazdu z aktywnego wyjazdu w feedzie GPS → Nominatim → OSRM, odświeżane co 90 s; tylko widok spedytora/admina). Etap 2 (nie zrobiony): porównanie km z GPS z trasą planowaną.

Bramka checklisty (r260): mechanik tworzący wyjazd lub zmieniający checklistę PRZED ustawia na wyjeździe `ck_mech_at`; kierowca musi ją potwierdzić (`ck_driver_ok.for===ck_mech_at`, po odpowiedziach przy wszystkich pozycjach) — do tego czasu zablokowane kafle Tankowanie/Finanse i przyciski kursu w czacie (`cfg.locked`). Kolejna zmiana przez mechanika wymaga ponownego potwierdzenia.

Faktury napraw (r262): `invoice_files:[{id,url,name,type:'pdf'|'image',pages[],pageCount}]` (stary `invoice_img` zostaje jako 1. strona/miniatura dla zgodności). PDF: oryginał w Storage `repairs/` (do pobrania) + strony podglądu JPEG ~1700 px (maks. 15). Spedytor widzi/pobiera faktury tylko własnych napraw (jak dotąd).

Mechanik (portal `?mechanic=`) NIGDY nie widzi kosztów ani faktur napraw (r264): pola z `MECH_HIDDEN_REPAIR_FIELDS` są usuwane z danych zaraz po pobraniu (`mechStripRepair`); zapis edycji przez mechanika scala z aktualnym rekordem z bazy, więc koszty/faktury nie giną. Każda nowa funkcja portalu mechanika musi to respektować.

Przebieg na kaflu pojazdu (r246/r265): źródła = tankowania kierowcy / rekordy paliwowe / `mileage_end` z końca wyjazdu; admin może wpisać ręcznie (`manual_odo{km,date,n}`, ołówek przy przebiegu; spedytor nie edytuje). Wpis ręczny obowiązuje, dopóki liczba wpisów przebiegu auta (`n`) się nie zmieni — nowy wpis kierowcy/zakończenie wyjazdu go zastępuje.

Nr rachunku kierowcy (r268): kafel `bank` w Kadry (`bank_account`, `bank_name`), z przyciskiem kopiowania (bez spacji); admin edytuje, spedytor widzi i kopiuje (`DA_RULES.bank='view'`). Portal mechanika usuwa te pola z danych kierowców.

Wspólne faktury zakupowe (r272): moduł `sharedinv` ("Faktury wspólne"), tabela `shared_invoices` w bazie TRANSPORTOWEJ (SQL: wspolne_faktury.sql), współdzielona z aplikacją „Obrót pojemników" (blok przenośny z `SH_ME`). Właściciel faktury (`owner` transport/obrot) ustawiany przez oboje, usuwanie = soft delete (`deleted`) przez oboje; `useSharedSync` tworzy/usuwa koszty w `tm_costs` (`shared_id`), status zapłaty płynie z pulpitu właściciela do wspólnej listy. Spedytor: moduł nie jest w `SPEDYTOR_MODULES` (faktury zakupowe/koszty bez dostępu).

Link do trasy (r278): pole `route_url` zlecenia (wpisywane w „Dodaj zlecenie” → „Uzupełnij ręcznie”, edytowalne ołówkiem / „Dodaj link” w kolumnie **Trasa** listy spedytora; przycisk „Otwórz trasę” w nowej karcie). Sortowanie list zleceń: najświeższe (po `created_at`, bez niego po dacie załadunku) u góry — `sortFreshFirst`. Suwaki: domyślnie cienkie 4 px (admin); szerokie 26 px + własny uchwyt `#tm-grip` dla `.tm-content` TYLKO na koncie spedytora (klasa `html.sw`, tylko mysz).

Edycja/usuwanie zlecenia przez spedytora (r285, r288/r293: własne zlecenia (`added_by_sped===imię i nazwisko`) ORAZ starsze bez znacznika autora; zleceń innego spedytora nie rusza — decyzja właściciela): w rozwiniętym wierszu `OrdersListLimited` (przyciski Edytuj/Usuń, kompaktowy modal: nr, daty, adresy, pojazd, fracht+waluta, link trasy, ręczne koszty, uwagi — BEZ klienta/zysków). Zablokowane, gdy do zlecenia jest faktura (`invForOrder`); usunięcie zablokowane także, gdy zlecenie ma nadpłaty (spedytor nie usuwa nadpłat). Blokada sprawdzana ponownie przy zapisie.

Stawka za km (r286): liczona od frachtu MINUS nadpłata (`rateBase=freight-ovpNum(o.overpay)`, tj. pierwotna kwota zlecenia: PDF 100 € + nadpłata −200 € → baza 300 €); dotyczy kolumn Stawka/km i sum w raportach oraz podglądu w formularzu. Fracht i ZYSK nadal liczone z faktycznego frachtu (`o.rate`) — nadpłata ich nie zmienia.

Audyt spedytora (r288, TYLKO dla admina; spedytor nie ma o tym informacji w UI): edycja zapisuje `sped_edits:[{at,by,ch:[{k,from,to}]}]` na zleceniu; „usunięcie” = miękkie `deleted_by_sped:{at,by}` (rekord zostaje w `tm_orders`). W `App` `db.orders` to widok BEZ usuniętych (`ordVis`/`setOrdVis` zachowują ukryte rekordy przy zapisie), pełna lista w `db.ordersRaw`. Admin: pomarańczowa kropka `SpedDot` przy zleceniu edytowanym, `SpedHist` w oknie edycji/szczegółach, przycisk „Zobacz usunięte przez spedytora zlecenia” na końcu listy (Przywróć / Usuń na stałe). Każda nowa lista zleceń ma korzystać z `db.orders` (nie z `ordersRaw`). Uwaga: dane audytu są technicznie w tej samej tabeli co zlecenia (UI je ukrywa).

Stawka/km na liście spedytora (r294): kolumna „Stawka/km” = (fracht − nadpłata)/km per zlecenie + pasek „Średnia stawka za km” (średnia ważona km, per waluta, widoczne zlecenia). Liczone WYŁĄCZNIE z frachtu, nadpłaty i km — bez kosztów, więc nie ujawnia zysku. Nie dokładać tu kosztów ani sum frachtu.
