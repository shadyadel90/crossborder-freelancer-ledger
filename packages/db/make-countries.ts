/**
 * Prints the inserts for currencies and countries from the two lists of `packages/domain/rules`:
 *   node packages/db/make-countries.ts
 * 014 holds what it printed on the day. A migration that has run is never edited, so when a list changes, put the new lines in a new file.
 */
import { CURRENCIES, exponentOf } from "@ledger/domain";
import { COUNTRIES } from "@ledger/domain/countries";

const insert = (table: string, rows: readonly string[]) => {
  const lines: string[] = [];
  for (let i = 0; i < rows.length; i += 10) lines.push(`  ${rows.slice(i, i + 10).join(", ")}`);
  return `INSERT INTO ${table} VALUES\n${lines.join(",\n")}\n  ON CONFLICT DO NOTHING;`;
};
console.log(insert("currencies", CURRENCIES.map((c) => `('${c}',${exponentOf(c)})`)));
console.log(insert("countries", Object.entries(COUNTRIES).map(([code, c]) => `('${code}','${c.region}','${c.currency}')`)));
