import { type Currency, exponentOf, isCurrency } from "@ledger/domain";
import { toAsciiDigits } from "./text.ts";

/** "01250.50" and "1250.5" are the same value. Kept as text, so no float is made. */
const bare = (whole: string, fraction = ""): string => {
  const w = whole.replace(/^0+(?=\d)/, ""), f = fraction.replace(/0+$/, "");
  return f ? `${w}.${f}` : w;
};

/**
 * Every value one printed number can stand for. "1,250.00" and "1.250,00" are both 1250. A lone mark before three
 * digits groups thousands, unless the currency has three decimals or is not known: "1.250" is then also one and a quarter.
 */
function valuesOf(printed: string, currency: string | null): string[] {
  const text = printed.replace(/[ ']/g, "");
  const marks = [...text.matchAll(/[.,]/g)];
  if (!marks.length) return [bare(text)];
  const last = marks.at(-1)!, before = text.slice(0, last.index), after = text.slice(last.index + 1);
  const grouped = (t: string, mark: string) => new RegExp(`^[1-9]\\d{0,2}(?:\\${mark}\\d{3})+$`).test(t);
  const other = last[0] === "." ? "," : ".";
  const found: string[] = [];
  if (grouped(text, last[0])) found.push(bare(text.replaceAll(last[0], "")));
  // Read as decimals: the mark appears once, and whatever is before it is plain or grouped by the other mark.
  const threeDecimals = !currency || !isCurrency(currency) || exponentOf(currency as Currency) === 3;
  if (!before.includes(last[0]) && (!before.includes(other) || grouped(before, other)) && (!found.length || threeDecimals)) found.push(bare(before.replaceAll(other, ""), after));
  return found;
}

/** True when this amount, as a value and not only as digits, is printed on the line. */
export function isPrinted(amount: string, line: string, currency: string | null): boolean {
  const [whole = "", fraction] = amount.split("."), wanted = bare(whole, fraction);
  // A space can group thousands or stand between two numbers, so the run is tried whole and in parts.
  const runs = toAsciiDigits(line).match(/\d[\d.,' ]*\d|\d/g) ?? [];
  return runs.some((run) => {
    const parts = run.trim().split(/ +/);
    const spaced = parts.flatMap((_, i) => parts.slice(i + 1).map((_, j) => parts.slice(i, i + j + 2)))
      .filter(([first, ...rest]) => /^\d{1,3}$/.test(first!) && rest.slice(0, -1).every((p) => /^\d{3}$/.test(p)) && /^\d{3}(?:[.,]\d+)?$/.test(rest.at(-1)!)).map((p) => p.join(""));
    // In a file with commas between its columns, "2026,250.00" is two cells. That is tried only when the whole cannot be one number.
    return [...parts, ...spaced].some((n) => {
      const values = valuesOf(n, currency);
      return (values.length ? values : n.split(",").flatMap((cell) => (cell ? valuesOf(cell, currency) : []))).includes(wanted);
    });
  });
}
