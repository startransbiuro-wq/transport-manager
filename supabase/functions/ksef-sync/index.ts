// KSeF → "Faktury wspólne" (r299)
// Supabase Edge Function: loguje się do KSeF tokenem, pobiera FAKTURY ZAKUPOWE (Subject2 = firma jest nabywcą)
// i dopisuje nowe do tabeli shared_invoices jako "nieprzypisane" (właściciela wybiera się w aplikacji).
// Jeden plik — można wkleić w Supabase › Edge Functions › Deploy a new function › Via Editor.
//
// Sekrety (Supabase › Edge Functions › Secrets):
//   KSEF_ACCOUNTS = [{"nip":"1234567890","token":"…","label":"STAR-TRANS"},{"nip":"…","token":"…","label":"DRÓB"}]
//     (albo pojedynczo: KSEF_NIP + KSEF_TOKEN)
//   KSEF_ENV      = PROD (domyślnie) | DEMO | TEST
// Opcjonalnie: KSEF_BASE_URL (tylko do testów), KSEF_MAX_XML (ile XML na jedno uruchomienie, domyślnie 14),
//   KSEF_START_DAYS (jak daleko wstecz przy pierwszym uruchomieniu, domyślnie 14).
import { KSeFClient } from "npm:ksef-client-ts@0.17.0";
import { XMLParser } from "npm:fast-xml-parser@4.5.0";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// szczegóły błędu z biblioteki KSeF (wszystkie własne pola: statusCode, errors, errorResponse, statusDescription, details…)
const errDet = (e: unknown): string => {
  try {
    const x = e as any, o: Record<string, unknown> = {};
    for (const k of Object.getOwnPropertyNames(x ?? {})) {
      if (k === "stack" || k === "message") continue;
      const v = x[k];
      o[k] = v instanceof Error ? String(v.message) : v;
    }
    if (x?.constructor?.name) o._type = x.constructor.name;
    return JSON.stringify(o);
  } catch { return ""; }
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- Supabase REST (service role) ----------
const H = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };
const sbGet = async (path: string) => {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { headers: H });
  if (!r.ok) throw new Error(`Supabase GET ${path.split("?")[0]}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return await r.json();
};
const sbPost = async (table: string, rows: unknown[], prefer = "return=minimal") => {
  const r = await fetch(`${SB_URL}/rest/v1/${table}`, { method: "POST", headers: { ...H, Prefer: prefer }, body: JSON.stringify(rows) });
  if (!r.ok) throw new Error(`Supabase POST ${table}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
};
const sbPatch = async (table: string, filter: string, body: unknown) => {
  const r = await fetch(`${SB_URL}/rest/v1/${table}?${filter}`, { method: "PATCH", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Supabase PATCH ${table}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
};
const getState = async (id: string) => {
  const rows = await sbGet(`ksef_state?id=eq.${encodeURIComponent(id)}&select=data`);
  return rows[0]?.data ?? null;
};
const setState = async (id: string, data: unknown) =>
  await sbPost("ksef_state", [{ id, data, updated_at: new Date().toISOString() }], "resolution=merge-duplicates,return=minimal");

// ---------- Pomocnicze (te same reguły co w aplikacji) ----------
const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const normInv = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const normSeller = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]/g, "");
const nrbClean = (s: unknown) => String(s ?? "").replace(/^PL/i, "").replace(/[^0-9]/g, "");
const KSEF_NR_RE = /\b\d{10}-\d{8}-[0-9A-F]{12}-[0-9A-F]{2}\b/i;
const num = (v: unknown) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return isNaN(x) ? 0 : x; };
const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------- Parser faktury FA(2)/FA(3) → rekord wspólnej listy ----------
const xp = new XMLParser({
  ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true,
  isArray: (name: string) => ["FaWiersz", "RachunekBankowy", "TerminPlatnosci", "Platnosc"].includes(name),
});
// deno-lint-ignore no-explicit-any
const parseFaXml = (xml: string, ksefNumber: string): any | null => {
  let doc;
  try { doc = xp.parse(xml); } catch { return null; }
  const root = doc?.Faktura; const fa = root?.Fa;
  if (!root || !fa) return null;
  const s1 = root.Podmiot1?.DaneIdentyfikacyjne ?? {}, s2 = root.Podmiot2?.DaneIdentyfikacyjne ?? {};
  let net = 0, vat = 0;
  for (const k of Object.keys(fa)) {
    if (/^P_13_\d+(_\d+)?$/.test(k)) net += num(fa[k]);
    else if (/^P_14_[1-5]$/.test(k)) vat += num(fa[k]);
  }
  const gross = num(fa.P_15);
  if (!net && gross) net = gross - vat;
  const rows = fa.FaWiersz ?? [];
  const items = rows.map((w: Record<string, string>) => ({
    nr: w.NrWierszaFa ?? "", name: w.P_7 ?? "", unit: w.P_8A ?? "", qty: w.P_8B ?? "", price_net: w.P_9A ?? "",
    net: w.P_11 ?? w.P_11A ?? "", vat_rate: w.P_12 ?? "", vat: w.P_11Vat ?? "", gross: w.P_11A ?? "", gtu: w.GTU ?? "",
  }));
  const rates = [...new Set(items.map((i: { vat_rate: string }) => i.vat_rate).filter(Boolean))] as string[];
  let vatRate = "23";
  if (rates.length === 1 && /^\d+$/.test(rates[0]) && [0, 5, 8, 23].includes(parseInt(rates[0]))) vatRate = rates[0];
  else if (rates.length === 1 && /^(zw|np|oo)/i.test(rates[0])) vatRate = "0";
  else if (net > 0) { const c = Math.round(vat / net * 100); if ([0, 5, 8, 23].includes(c)) vatRate = String(c); }
  const pay = (fa.Platnosc ?? [])[0];
  const bank = (pay?.RachunekBankowy ?? []).map((b: Record<string, string>) => b.NrRB).find(Boolean) ?? "";
  const term = ((pay?.TerminPlatnosci ?? [])[0] ?? {}).Termin ?? "";
  const adr = root.Podmiot1?.Adres ?? {};
  return {
    date: fa.P_1 ?? "", sale_date: fa.P_6 ?? "", category: "",
    seller: s1.Nazwa ?? "", seller_nip: s1.NIP ?? "", buyer_nip: s2.NIP ?? "", invoice_number: fa.P_2 ?? "",
    amount_net: r2(net), vat_rate: vatRate, amount_gross: r2(gross), currency: String(fa.KodWaluty ?? "PLN").toUpperCase(),
    description: items.map((i: { name: string }) => i.name).filter(Boolean).join(", ").slice(0, 140), items,
    ksef_number: ksefNumber, ksef: true,
    seller_bank: nrbClean(bank), seller_addr: [adr.AdresL1, adr.AdresL2].filter(Boolean).join(", "), due_date: term,
  };
};

// Ta sama faktura? (numer KSeF albo numer faktury + sprzedawca) — jak findDupCost w aplikacji
// deno-lint-ignore no-explicit-any
const findDup = (r: any, list: any[]) => {
  const k = String(r.ksef_number || "").toUpperCase(), inv = normInv(r.invoice_number);
  const nip = onlyDigits(r.seller_nip) || (KSEF_NR_RE.test(k) ? k.slice(0, 10) : ""), sn = normSeller(r.seller);
  return list.find((c) => {
    if (k && c.ksef_number && String(c.ksef_number).toUpperCase() === k) return true;
    if (!inv || normInv(c.invoice_number) !== inv) return false;
    const cn = onlyDigits(c.seller_nip) || (KSEF_NR_RE.test(String(c.ksef_number || "")) ? String(c.ksef_number).slice(0, 10) : "");
    if (nip && cn) return nip === cn;
    const cs = normSeller(c.seller);
    return sn.length >= 4 && cs.length >= 4 && (sn === cs || sn.includes(cs) || cs.includes(sn));
  }) ?? null;
};
// uzupełniamy tylko braki w istniejącym rekordzie (np. wgranym wcześniej z CSV)
// deno-lint-ignore no-explicit-any
const enrichPatch = (d: any, r: any) => {
  // deno-lint-ignore no-explicit-any
  const p: any = {};
  if (!d.ksef_number && r.ksef_number) { p.ksef_number = r.ksef_number; p.ksef = true; }
  if (!d.seller_nip && r.seller_nip) p.seller_nip = r.seller_nip;
  if (!(d.items && d.items.length) && r.items?.length) p.items = r.items;
  if (!d.due_date && r.due_date) p.due_date = r.due_date;
  if (!d.seller_bank && r.seller_bank) p.seller_bank = r.seller_bank;
  if (!d.seller_addr && r.seller_addr) p.seller_addr = r.seller_addr;
  if (!d.sale_date && r.sale_date) p.sale_date = r.sale_date;
  return p;
};

// ---------- Synchronizacja jednego konta (NIP) ----------
type Account = { nip: string; token: string; label?: string };
const isoNow = () => new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// deno-lint-ignore no-explicit-any
async function syncAccount(acc: Account, existing: any[], opts: { since?: string; month?: string; maxXml: number; startDays: number; dry: boolean }) {
  const env = (Deno.env.get("KSEF_ENV") || "PROD").toUpperCase();
  const base = Deno.env.get("KSEF_BASE_URL");
  // deno-lint-ignore no-explicit-any
  const client: any = new KSeFClient(base ? { environment: env as never, baseUrl: base } : { environment: env as never });
  try {
    await client.loginWithToken(acc.token, acc.nip);
  } catch (e) {
    throw new Error(`Logowanie do KSeF (${acc.nip}, ${Deno.env.get("KSEF_ENV") ?? "PROD"}): ${String((e as any)?.message ?? e)} ${errDet(e)}`.slice(0, 900));
  }

  const stId = `cursor:${acc.nip}`;
  const st = (await getState(stId)) ?? {};
  let from: string = opts.since ? `${opts.since}T00:00:00.000Z` : st.from ?? new Date(Date.now() - opts.startDays * 864e5).toISOString();
  // tryb miesiąca: faktury z datą wystawienia w danym miesiącu (kursor nietknięty); zakres rozszerzony o dzień i przycięty po issueDate
  let monthFrom = "", monthTo = "";
  if (opts.month) {
    const [yy, mm] = opts.month.split("-").map(Number);
    monthFrom = new Date(Date.UTC(yy, mm - 1, 1) - 864e5).toISOString();
    monthTo = new Date(Date.UTC(yy, mm, 1) + 864e5).toISOString();
    from = monthFrom;
  }
  const filters = () => ({
    subjectType: "Subject2",
    dateRange: opts.month
      ? { dateType: "Issue", from: monthFrom, to: monthTo }
      : { dateType: "PermanentStorage", from, restrictToPermanentStorageHwmDate: true },
  });
  const res = { nip: acc.nip, label: acc.label ?? acc.nip, added: 0, enriched: 0, skipped: 0, pending: 0, seen: 0, maxIssue: "", errors: [] as string[], from };
  let xmlLeft = opts.maxXml, stop = false, lastDate: string | null = null, hwm: string | undefined;

  const byKsef = new Set(existing.map((e) => String(e.data.ksef_number || "").toUpperCase()).filter(Boolean));
  const flat = existing.map((e) => e.data);

  while (!stop) {
    // jedno okno zapytań: PermanentStorage od `from` do HWM; przy isTruncated kontynuujemy od ostatniej daty
    let offset = 0, truncated = false, last: string | null = null, any = false;
    for (;;) {
      let page: any;
      try {
        page = await client.invoices.queryInvoiceMetadata(
          filters(), offset, 100, "Asc");
      } catch (e) {
        // przy 400 pytamy KSeF bezpośrednio, żeby zobaczyć surową przyczynę (biblioteka potrafi ją zgubić)
        let raw = "";
        if ((e as any)?.statusCode === 400) {
          try {
            const urls: Record<string, string> = { PROD: "https://api.ksef.mf.gov.pl", DEMO: "https://api-demo.ksef.mf.gov.pl", TEST: "https://api-test.ksef.mf.gov.pl" };
            const rb = (base ?? urls[env] ?? urls.PROD).replace(/\/+$/, "");
            const rr = await fetch(`${rb}/v2/invoices/query/metadata?pageOffset=${offset}&pageSize=100&sortOrder=Asc`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${client.authManager?.getAccessToken?.() ?? ""}` },
              body: JSON.stringify(filters()),
            });
            raw = ` | KSeF HTTP ${rr.status}: ${(await rr.text()).slice(0, 600)}`;
          } catch (e2) { raw = ` | bezpośrednie zapytanie nie wyszło: ${String((e2 as Error).message ?? e2)}`; }
        }
        throw new Error(`Lista faktur (od ${from}): ${String((e as any)?.message ?? e)} ${errDet(e)}${raw}`.slice(0, 1200));
      }
      hwm = page.permanentStorageHwmDate ?? hwm;
      truncated = !!page.isTruncated;
      const list = page.invoices ?? [];
      for (const m of list) {
        if (opts.month && !String(m.issueDate ?? "").startsWith(opts.month)) continue;   // poza wybranym miesiącem
        any = true; last = m.permanentStorageDate ?? last;
        res.seen++; { const id = String(m.issueDate ?? ""); if (id > res.maxIssue) res.maxIssue = id; }   // diagnostyka: ile faktur zwraca KSeF i do jakiej daty
        const kn = String(m.ksefNumber || "").toUpperCase();
        if (byKsef.has(kn)) { res.skipped++; lastDate = m.permanentStorageDate ?? lastDate; continue; }
        if (xmlLeft <= 0) { res.pending++; stop = true; continue; }
        if (opts.dry) { res.added++; xmlLeft--; lastDate = m.permanentStorageDate ?? lastDate; continue; }
        try {
          const got = await client.invoices.getInvoice(m.ksefNumber);
          const xml = typeof got === "string" ? got : got.xml;
          xmlLeft--;
          const rec = parseFaXml(xml, m.ksefNumber) ?? {
            date: m.issueDate, seller: m.seller?.name ?? "", seller_nip: m.seller?.nip ?? "", invoice_number: m.invoiceNumber,
            amount_net: m.netAmount, vat_rate: "23", amount_gross: m.grossAmount, currency: m.currency ?? "PLN", description: "",
            ksef_number: m.ksefNumber, ksef: true,
          };
          const dup = findDup(rec, flat);
          if (dup) {
            const row = existing.find((e) => e.data === dup);
            const p = enrichPatch(dup, rec);
            if (row && row.id && Object.keys(p).length) {
              Object.assign(dup, p); await sbPatch("shared_invoices", `id=eq.${row.id}`, { data: dup }); res.enriched++;
            } else res.skipped++;
          } else {
            const data = { ...rec, owner: null, paid: false, uploaded_by: "KSeF (auto)", uploaded_at: isoNow(), ksef_auto: true,
              ksef_buyer_nip: acc.nip, ksef_invoice_type: m.invoiceType ?? "" };
            await sbPost("shared_invoices", [{ data }]);
            flat.push(data); existing.push({ id: "", data }); res.added++;
          }
          byKsef.add(kn);
          lastDate = m.permanentStorageDate ?? lastDate;
        } catch (e) {
          const msg = String((e as Error).message || e);
          res.errors.push(`${m.ksefNumber}: ${msg.slice(0, 160)}`);
          if (/429|rate/i.test(msg) || (e as { name?: string }).name === "KSeFRateLimitError") { stop = true; xmlLeft = 0; }
          res.pending++; stop = true; // nie przesuwamy kursora ponad niepobraną fakturę
          break;
        }
        await sleep(250);
      }
      if (stop || !page.hasMore) break;
      offset += 1; // pageOffset w KSeF = numer strony (0,1,2…), nie liczba pominiętych faktur
    }
    if (stop) break;
    if (!opts.month && truncated && last && last !== from) { from = last; continue; }   // kolejne okno (tylko gdy jest postęp)
    break;
  }
  // kursor: po komplecie → HWM; przy przerwie → ostatnia przetworzona faktura (duplikaty i tak są pomijane)
  if (!opts.dry && !opts.month) {
    const next = stop ? (lastDate ?? res.from) : (hwm ?? lastDate ?? from);
    await setState(stId, { from: next, at: isoNow() });
  }
  return res;
}

// ---------- Handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch { /* puste body */ }

  let accounts: Account[] = [];
  try {
    const raw = Deno.env.get("KSEF_ACCOUNTS");
    if (raw) accounts = JSON.parse(raw);
    else if (Deno.env.get("KSEF_NIP") && Deno.env.get("KSEF_TOKEN")) accounts = [{ nip: Deno.env.get("KSEF_NIP")!, token: Deno.env.get("KSEF_TOKEN")! }];
  } catch { return json({ ok: false, error: "KSEF_ACCOUNTS nie jest poprawnym JSON-em." }, 500); }
  accounts = accounts.filter((a) => a && onlyDigits(a.nip).length === 10 && a.token);
  if (!accounts.length) return json({ ok: false, error: "Brak skonfigurowanego konta KSeF (sekret KSEF_ACCOUNTS albo KSEF_NIP + KSEF_TOKEN)." }, 500);

  // status = blokada + ograniczenie częstotliwości (limity API KSeF)
  let status = null;
  try { status = await getState("status"); } catch (e) {
    return json({ ok: false, error: "Brak tabeli ksef_state — uruchom plik ksef_sync.sql w Supabase. (" + (e as Error).message + ")" }, 500);
  }
  const nowMs = Date.now();
  if (status?.running_at && nowMs - Date.parse(status.running_at) < 10 * 60e3) return json({ ok: true, skipped: "running", status });
  let catchup = 0;
  if (body.auto) {
    // wywołanie z harmonogramu (co minutę): pełna synchronizacja raz na godzinę; jeśli została niepobrana reszta (pending>0), kontynuujemy co ~minutę aż do końca
    const age = status?.at ? nowMs - Date.parse(status.at) : Infinity;
    const prevPending = Number(status?.pending ?? 0), prevCatch = Number(status?.catchup ?? 0);
    if (status?.ok === false && age < 10 * 60e3) return json({ ok: true, skipped: "error-wait", status });        // po błędzie próbujemy ponownie dopiero po 10 min
    if (prevPending > 0 && prevCatch < 40) { if (age < 55e3) return json({ ok: true, skipped: "recent", status }); catchup = prevCatch + 1; }  // limit 40 kolejnych partii, potem wraca rytm godzinny
    else if (age < 55 * 60e3) return json({ ok: true, skipped: "idle", status });
  } else if (!body.force && status?.at && nowMs - Date.parse(status.at) < 2 * 60e3) return json({ ok: true, skipped: "recent", status });
  await setState("status", { ...(status ?? {}), running_at: isoNow() });

  const maxXml = Math.max(1, parseInt(Deno.env.get("KSEF_MAX_XML") || "14"));
  const startDays = Math.max(1, parseInt(Deno.env.get("KSEF_START_DAYS") || "14"));
  const out = { at: isoNow(), ok: true, added: 0, enriched: 0, pending: 0, seen: 0, maxIssue: "", catchup: 0, accounts: [] as unknown[], errors: [] as string[], running_at: null as string | null };
  try {
    // PostgREST zwraca max ~1000 wierszy na zapytanie — pobieramy stronami (inaczej duplikaty/nowe faktury byłyby błędnie oceniane)
    const existing: any[] = [];
    for (let off = 0, g = 0; g < 40; g++) {
      const rows = await sbGet(`shared_invoices?select=id,data&order=created_at.asc,id.asc&limit=1000&offset=${off}`);
      if (!rows.length) break;
      existing.push(...rows); off += rows.length;
    }
    for (const acc of accounts) {
      try {
        const r = await syncAccount(acc, existing, { since: body.since, month: /^\d{4}-(0[1-9]|1[0-2])$/.test(String(body.month ?? "")) ? String(body.month) : undefined, maxXml, startDays, dry: !!body.dry });
        out.accounts.push(r); out.added += r.added; out.enriched += r.enriched; out.pending += r.pending; out.seen += r.seen; if (r.maxIssue > out.maxIssue) out.maxIssue = r.maxIssue;
        r.errors.forEach((e) => out.errors.push(`${r.label}: ${e}`));
      } catch (e) {
        out.errors.push(`${acc.label ?? acc.nip}: ${String((e as Error).message || e).slice(0, 1000)}`);
        out.accounts.push({ nip: acc.nip, label: acc.label ?? acc.nip, failed: true });
      }
    }
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.ok = false; out.errors.push(String((e as Error).message || e).slice(0, 1000));
  }
  out.catchup = out.pending > 0 ? catchup : 0;
  if (!body.dry) await setState("status", out); else await setState("status", { ...(status ?? {}), running_at: null });
  return json(out);
});
