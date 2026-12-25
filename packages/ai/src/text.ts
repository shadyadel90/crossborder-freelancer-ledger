/** Clean-up that keeps line numbers stable, so a proposal can point back at the original. */
const DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";

export function toAsciiDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
}

/** Characters nobody can see: byte order mark, zero-width and direction marks. */
const INVISIBLE = /[\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u2069]/g;

export function cleanText(text: string): string {
  return text.normalize("NFKC").replace(INVISIBLE, "").replace(/\r\n?/g, "\n").replace(/[\u00A0\u202F]/g, " ");
}

/** Short English and full Arabic names of the months. */
export const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
};

/** The cells of one line of a file with a separator, with quotes taken off. */
export function splitRow(line: string, sep: string): string[] {
  const cells: string[] = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (c === sep && !quoted) { cells.push(cell.trim()); cell = ""; }
    else cell += c;
  }
  return [...cells, cell.trim()];
}

/** The form used in the cache key: same content, same key, whatever the spacing or digits. */
export function cacheForm(text: string): string {
  return toAsciiDigits(cleanText(text)).split("\n").map((l) => l.trim().replace(/\s+/g, " ")).filter(Boolean).join("\n");
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
