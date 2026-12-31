import { type PublishedRate, type RateSource, addDays, isCurrency, isIsoDate, parseRate } from "@ledger/domain";

/** What a source said, and how many of its lines were left out because their currency is not known here. */
export interface Feed { rows: PublishedRate[]; skipped: number }
/** Why a feed was not used. It never holds a word of the feed. */
export class BadFeed extends Error { override name = "BadFeed"; }
export type Get = (url: string) => Promise<string>;

const ECB = "https://www.ecb.europa.eu/stats/eurofxref/", TREASURY = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange";
const MOST = 2_000_000, WAIT = 20_000;

/** Only the two addresses above are ever asked. A redirect is refused, wherever it leads. */
export async function getFeed(url: string, ask: typeof fetch = fetch, most = MOST): Promise<string> {
  if (!url.startsWith(ECB) && !url.startsWith(`${TREASURY}?`)) throw new BadFeed("address not allowed");
  let answer: Response;
  try { answer = await ask(url, { redirect: "error", signal: AbortSignal.timeout(WAIT), headers: { accept: "application/xml, application/json" } }); } catch { throw new BadFeed("no answer"); }
  if (answer.status !== 200 || !answer.body) { await answer.body?.cancel().catch(() => {}); throw new BadFeed(`status ${answer.status}`); }
  const parts: Uint8Array[] = []; let size = 0;
  try {
    const reader = answer.body.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      if ((size += next.value.length) > most) { await reader.cancel().catch(() => {}); throw new BadFeed("too large"); }
      parts.push(next.value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts));
  } catch (e) { throw e instanceof BadFeed ? e : new BadFeed("broken off"); }
}

/** A plain decimal above zero, no longer than an entry can hold. */
function figure(text: unknown): string {
  if (typeof text !== "string") throw new BadFeed("a rate is not text");
  try { parseRate(text); } catch { throw new BadFeed("a rate is not a plain decimal above zero"); }
  return text;
}
function dayUpTo(text: unknown, latest: string): string {
  if (typeof text !== "string" || !isIsoDate(text) || text < "1999-01-01" || text > latest) throw new BadFeed("a day is wrong");
  return text;
}

/** The European Central Bank's file: a day holds one line for each currency, and says how many of it one euro buys. */
export function readEcb(xml: string, today: string): Feed {
  const rows: PublishedRate[] = [], seen = new Set<string>(); let skipped = 0, day = "", depth = 0;
  if (!/^\uFEFF?<\?xml [^>]*\?>\s*<gesmes:Envelope\s/.test(xml) || !/<\/gesmes:Envelope>\s*$/.test(xml) || /<!/.test(xml)) throw new BadFeed("not the file of the European Central Bank");
  const from = xml.indexOf("<Cube>"), to = xml.lastIndexOf("</Cube>");
  if (from < 0 || to < from) throw new BadFeed("no rates in it");
  // Every tag between the first and the last has to be one of these four. Anything else is a file of another shape.
  const TAG = /\s*(?:(<Cube>)|<Cube time=(["'])([^"'<>]*)\2\s*>|<Cube currency=(["'])([^"'<>]*)\4 rate=(["'])([^"'<>]*)\6\s*\/>|(<\/Cube>))/y, part = xml.slice(from, to + "</Cube>".length);
  while (TAG.lastIndex < part.length) {
    const m = TAG.exec(part);
    if (!m) throw new BadFeed("a tag that is not known");
    if (m[1]) { if (depth !== 0 || TAG.lastIndex !== "<Cube>".length) throw new BadFeed("tags in the wrong order"); depth = 1; }
    else if (m[2]) { if (depth !== 1) throw new BadFeed("tags in the wrong order"); day = dayUpTo(m[3], addDays(today, 1)); depth = 2; }
    else if (m[4]) {
      if (depth !== 2) throw new BadFeed("tags in the wrong order");
      const quote = m[5]!, rate = figure(m[7]), key = `${day} ${quote}`;
      if (seen.has(key)) throw new BadFeed("a currency twice on one day");
      seen.add(key);
      if (isCurrency(quote) && quote !== "EUR") rows.push({ source: "ecb", quote, day, rate }); else skipped++;
    } else depth--;
  }
  if (depth !== 0 || !rows.length) throw new BadFeed("no rates in it");
  return { rows, skipped };
}

/**
 * The names the US Treasury gives, as in its list of September 2026. A name that could mean two currencies is left out: Cuba, which has two lines,
 * Syria, whose new pound has the name of the old one, and the countries that pay in US dollars.
 */
const NAMES: Readonly<Record<string, string>> = {
  "Afghanistan-Afghani": "AFN", "Albania-Lek": "ALL", "Algeria-Dinar": "DZD", "Angola-Kwanza": "AOA", "Antigua & Barbuda-East Caribbean Dollar": "XCD", "Argentina-Peso": "ARS", "Armenia-Dram": "AMD", "Australia-Dollar": "AUD", "Azerbaijan-Manat": "AZN",
  "Bahamas-Dollar": "BSD", "Bahrain-Dinar": "BHD", "Bangladesh-Taka": "BDT", "Barbados-Dollar": "BBD", "Belarus-New Ruble": "BYN", "Belize-Dollar": "BZD", "Benin-Cfa Franc": "XOF", "Bermuda-Dollar": "BMD", "Bolivia-Boliviano": "BOB", "Bosnia-Marka": "BAM", "Botswana-Pula": "BWP", "Brazil-Real": "BRL", "Brunei-Dollar": "BND", "Burkina Faso-Cfa Franc": "XOF", "Burundi-Franc": "BIF",
  "Cambodia-Riel": "KHR", "Cameroon-Cfa Franc": "XAF", "Canada-Dollar": "CAD", "Cape Verde-Escudo": "CVE", "Cayman Islands-Dollar": "KYD", "Central African Republic-Cfa Franc": "XAF", "Chad-Cfa Franc": "XAF", "Chile-Peso": "CLP", "China-Renminbi": "CNY", "Colombia-Peso": "COP", "Comoros-Franc": "KMF", "Congo-Cfa Franc": "XAF", "Costa Rica-Colon": "CRC", "Cote D'Ivoire-Cfa Franc": "XOF", "Curacao-Caribbean Guilder": "XCG", "Czech Republic-Koruna": "CZK",
  "Democratic Republic Of Congo-Congolese Franc": "CDF", "Denmark-Krone": "DKK", "Djibouti-Franc": "DJF", "Dominican Republic-Peso": "DOP", "Egypt-Pound": "EGP", "Equatorial Guinea-Cfa Franc": "XAF", "Eritrea-Nakfa": "ERN", "Eswatini-Lilangeni": "SZL", "Ethiopia-Birr": "ETB", "Euro Zone-Euro": "EUR", "Fiji-Dollar": "FJD",
  "Gabon-Cfa Franc": "XAF", "Gambia-Dalasi": "GMD", "Georgia-Lari": "GEL", "Ghana-Cedi": "GHS", "Grenada-East Caribbean Dollar": "XCD", "Guatemala-Quetzal": "GTQ", "Guinea Bissau-Cfa Franc": "XOF", "Guinea-Franc": "GNF", "Guyana-Dollar": "GYD", "Haiti-Gourde": "HTG", "Honduras-Lempira": "HNL", "Hong Kong-Dollar": "HKD", "Hungary-Forint": "HUF",
  "Iceland-Krona": "ISK", "India-Rupee": "INR", "Indonesia-Rupiah": "IDR", "Iran-Rial": "IRR", "Iraq-Dinar": "IQD", "Israel-Shekel": "ILS", "Jamaica-Dollar": "JMD", "Japan-Yen": "JPY", "Jordan-Dinar": "JOD", "Kazakhstan-Tenge": "KZT", "Kenya-Shilling": "KES", "Korea-Won": "KRW", "Kuwait-Dinar": "KWD", "Kyrgyzstan-Som": "KGS",
  "Laos-Kip": "LAK", "Lebanon-Pound": "LBP", "Lesotho-Maloti": "LSL", "Liberia-Dollar": "LRD", "Libya-Dinar": "LYD", "Madagascar-Ariary": "MGA", "Malawi-Kwacha": "MWK", "Malaysia-Ringgit": "MYR", "Maldives-Rufiyaa": "MVR", "Mali-Cfa Franc": "XOF", "Mauritania-Ouguiya": "MRU", "Mauritius-Rupee": "MUR", "Mexico-Peso": "MXN", "Moldova-Leu": "MDL", "Mongolia-Tugrik": "MNT", "Morocco-Dirham": "MAD", "Mozambique-Metical": "MZN", "Myanmar-Kyat": "MMK",
  "Namibia-Dollar": "NAD", "Nepal-Rupee": "NPR", "New Zealand-Dollar": "NZD", "Nicaragua-Cordoba": "NIO", "Niger-Cfa Franc": "XOF", "Nigeria-Naira": "NGN", "Norway-Krone": "NOK", "Oman-Rial": "OMR", "Pakistan-Rupee": "PKR", "Papua New Guinea-Kina": "PGK", "Paraguay-Guarani": "PYG", "Peru-Sol": "PEN", "Philippines-Peso": "PHP", "Poland-Zloty": "PLN", "Qatar-Riyal": "QAR",
  "Republic Of North Macedonia-Denar": "MKD", "Romania-New Leu": "RON", "Russia-Ruble": "RUB", "Rwanda-Franc": "RWF", "Sao Tome & Principe-New Dobras": "STN", "Saudi Arabia-Riyal": "SAR", "Senegal-Cfa Franc": "XOF", "Serbia-Dinar": "RSD", "Seychelles-Rupee": "SCR", "Sierra Leone-Leone": "SLE", "Singapore-Dollar": "SGD", "Solomon Islands-Dollar": "SBD", "Somali-Shilling": "SOS", "South Africa-Rand": "ZAR", "South Sudan-Sudanese Pound": "SSP", "Sri Lanka-Rupee": "LKR", "St. Lucia-East Caribbean Dollar": "XCD", "Sudan-Pound": "SDG", "Suriname-Dollar": "SRD", "Sweden-Krona": "SEK", "Switzerland-Franc": "CHF",
  "Taiwan-Dollar": "TWD", "Tajikistan-Somoni": "TJS", "Tanzania-Shilling": "TZS", "Thailand-Baht": "THB", "Togo-Cfa Franc": "XOF", "Tonga-Pa'Anga": "TOP", "Trinidad & Tobago-Dollar": "TTD", "Tunisia-Dinar": "TND", "Turkey-New Lira": "TRY", "Turkmenistan-New Manat": "TMT", "Uganda-Shilling": "UGX", "Ukraine-Hryvnia": "UAH", "United Arab Emirates-Dirham": "AED", "United Kingdom-Pound": "GBP", "Uruguay-Peso": "UYU", "Uzbekistan-Som": "UZS",
  "Vanuatu-Vatu": "VUV", "Venezuela-Bolivar Soberano": "VES", "Vietnam-Dong": "VND", "Western Samoa-Tala": "WST", "Yemen-Rial": "YER", "Zambia-New Kwacha": "ZMW", "Zimbabwe-Gold": "ZWG",
};
export const TREASURY_NAMES = NAMES;

/** The Treasury's answer: how many of a currency one US dollar buys, from `effective_date` on. A rate that moved a lot gets a second line inside the quarter. */
export function readTreasury(json: string, today: string): Feed {
  let answer: { data?: unknown; meta?: Record<string, unknown> };
  try { answer = JSON.parse(json); } catch { throw new BadFeed("not JSON"); }
  const data = answer?.data;
  if (!Array.isArray(data) || !data.length) throw new BadFeed("no rates in it");
  if (answer.meta?.["total-count"] !== data.length) throw new BadFeed("not the whole list");
  const kept = new Map<string, { row: PublishedRate; record: string; agrees: boolean }>(); let skipped = 0;
  for (const line of data as Record<string, unknown>[]) {
    const name = line?.country_currency_desc;
    if (typeof name !== "string") throw new BadFeed("a line without a name");
    if (!Object.hasOwn(NAMES, name)) { skipped++; continue; }
    const quote = NAMES[name]!, rate = figure(line.exchange_rate), record = dayUpTo(line.record_date, addDays(today, 1)), day = dayUpTo(line.effective_date, addDays(today, 100)), key = `${day} ${quote}`, was = kept.get(key);
    // Several countries share a currency. One quarter with two figures for it says nothing that can be used, and the newer of two quarters counts.
    if (!was || was.record < record) kept.set(key, { row: { source: "treasury", quote, day, rate }, record, agrees: true });
    else if (was.record === record && was.row.rate !== rate) was.agrees = false;
  }
  const rows = [...kept.values()].filter((k) => k.agrees).map((k) => k.row);
  if (!rows.length) throw new BadFeed("no rates in it");
  return { rows, skipped: skipped + kept.size - rows.length };
}

/** `lately`: read in the last day and a half. Otherwise more is asked for, so that no day is missing after a pause. */
export async function askSource(source: RateSource, get: Get, today: string, lately: boolean): Promise<Feed> {
  if (source === "ecb") return readEcb(await get(`${ECB}eurofxref-${lately ? "daily" : "hist-90d"}.xml`), today);
  const since = addDays(today, lately ? -130 : -460);
  return readTreasury(await get(`${TREASURY}?fields=country_currency_desc,exchange_rate,record_date,effective_date&filter=record_date:gte:${since}&sort=-record_date&page[size]=5000`), today);
}
