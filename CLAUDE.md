# Zasady projektu (STAR-TRANS Transport Manager)

## STAŁA ZASADA — konto SPEDYTORA
Konto/link spedytora (stanowisko `spedytor`, preset "Ustaw jako spedytora", `?spedytor=TOKEN`, flaga `spedLimited`)
**NIGDY nie może widzieć zysków z pojedynczego zlecenia ani zysków łącznych** — ani w obecnych, ani w żadnych
przyszłych funkcjach (zlecenia, faktury, raporty, dashboard, finanse, eksporty). Dotyczy też kosztów/marż/sum
z których zysk można wyliczyć. Każda nowa funkcja dostępna dla spedytora musi to respektować.

Spedytor widzi w module Zlecenia tylko: listę zleceń (`OrdersListLimited`: kwoty tylko Fracht i Nadpłata — bez kosztów, zysków i sum), podgląd faktury (`Invoices previewOnly`),
datę doręczenia dokumentów z faktury (`delivery_date`, pomarańczowa kropka; tylko odczyt), podgląd 1. strony PDF zlecenia, kolumny Nadpłata (tylko kwoty nadpłat — nigdy zyski) i Uwagi (wyłącznie ręcznie wpisane `manual_notes`, bez uwag z PDF), bez kontrahenta, przycisk "Dodaj zlecenie" (PDF) na liście i nadpłaty (tylko podgląd — bez ręcznego dodawania, zmieniania i usuwania).

**Decyzja właściciela (2026-12-19):** w rozwiniętym wierszu listy zleceń spedytor widzi też ręczne pola kosztowe (przebieg, hotel, autostrady, parking, dodatek do paliwa, inne) — świadoma zgoda. Nadal NIE wolno pokazywać wyliczonego zysku, marży ani żadnych sum/zestawień.
