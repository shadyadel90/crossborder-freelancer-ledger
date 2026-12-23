/**
 * Runs every synthetic document through the real pipeline: type check, text or OCR, gateway,
 * grounding. Uses live providers when keys are set, and the offline mock otherwise.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { ExtractionGateway, microUsdToText, type TenantScope } from "@ledger/ai";
import { providersFromEnv } from "@ledger/ai/live";
import { REGION_OF, inspect } from "@ledger/files";
import { toText } from "@ledger/files/to-text";
import { GATES } from "./gates.ts";
import { type CaseScore, type EvalCase, scoreCase, total } from "./score.ts";

const here = new URL("./", import.meta.url);
const providers = providersFromEnv();
const live = providers.some((p) => p.mode === "live");
const gateway = new ExtractionGateway({ providers, limits: { callsPerDay: 10_000, microUsdPerDay: 5_000_000n } });

async function runSet(name: string, folder: string): Promise<CaseScore[]> {
  const cases = JSON.parse(readFileSync(new URL(`cases/${name}.json`, here), "utf8")) as EvalCase[];
  const scores: CaseScore[] = [];
  for (const c of cases) {
    const bytes = new Uint8Array(readFileSync(new URL(`${folder}/${c.file}`, here)));
    const type = inspect(c.file, bytes);
    if (!type.ok) throw new Error(`${c.file}: ${type.refusal}`);
    const scope: TenantScope = { tenantId: `eval-${name}`, regionId: REGION_OF[c.country], countryCode: c.country };
    scores.push(scoreCase(c, await gateway.extract(scope, await toText(type.mediaType, bytes))));
  }
  return scores;
}

const dev = await runSet("dev", "fixtures");
const holdout = existsSync(new URL("cases/holdout.json", here)) ? await runSet("holdout", "holdout") : [];
const gates = await Promise.all(GATES.map(async (g) => ({ id: g.id, claim: g.claim, pass: await g.run() })));

const version = (() => { try { return execFileSync("tesseract", ["--version"], { encoding: "utf8" }).split("\n")[0]; } catch { return "not installed"; } })();
const report = {
  ranAt: new Date().toISOString(),
  reader: { mode: live ? "live" : "mock", providers: providers.map((p) => `${p.name} (${p.model})`) },
  ocr: version,
  sets: { dev: { totals: total(dev), cases: dev }, holdout: { totals: total(holdout), cases: holdout } },
  gates,
};
const json = JSON.stringify(report, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
writeFileSync(new URL(`reports/${live ? "live" : "mock"}-latest.json`, here), `${json}\n`);

const label = live ? "LIVE RUN" : "STUB RUN. The reader is a small rule-based program, not a language model. These figures are not model accuracy.";
const table = (scores: CaseScore[]) => ["| Document | Result | Right | Blank | Wrong | Notes |", "|---|---|---|---|---|---|",
  ...scores.map((s) => `| ${s.file} | ${s.pass ? "pass" : "miss"} | ${s.right} | ${s.blank} | ${s.wrong} | ${s.notes.join("; ") || (s.repaired ? "repaired once" : "")} |`)].join("\n");
const headline = (name: string, scores: CaseScore[]) => {
  const t = total(scores);
  const fields = t.right + t.blank + t.wrong;
  return `**${name}**: ${t.passed} of ${t.documents} documents fully right. Of ${fields} fields on matched lines, ${t.right} right, ${t.blank} left blank, ${t.wrong} wrong. ${t.missedLines} lines missed, ${t.extraLines} extra. Instructions flagged in ${t.injectionsCaught} of ${t.injections} documents that had one, ${t.falseAlarms} false alarms. ${t.repaired} repaired. Cost ${t.costMicroUsd} micro-USD (${microUsdToText(t.costMicroUsd)})${live ? "" : ", simulated"}.`;
};
writeFileSync(new URL(`reports/${live ? "live" : "mock"}-latest.md`, here), `# Eval report

> ${label}

Reader: ${report.reader.providers.join(", ")}. OCR: ${version}. Run at ${report.ranAt}.
All documents are synthetic. A document passes only when every line and every field is right, nothing extra is proposed, and the instruction check agrees.

${headline("Development set", dev)} The reader was written against these documents, so this figure shows regressions and nothing more.

${headline("Blind set", holdout)} These were written by a separate agent that did not see the reader's code. The reader has not been changed to fit them.

## Rules that must always hold: ${gates.filter((g) => g.pass).length} of ${gates.length}

${gates.map((g) => `- ${g.pass ? "PASS" : "FAIL"} ${g.id}: ${g.claim}`).join("\n")}

## Development set

${table(dev)}

## Blind set

${table(holdout)}
`);
console.log(label);
console.log(headline("Development", dev));
for (const s of dev) if (!s.pass) console.log(`  ${s.file}: ${s.notes.join("; ")}`);
if (holdout.length) console.log(headline("Blind", holdout));
if (process.argv.includes("--holdout-notes")) for (const s of holdout) if (!s.pass) console.log(`  ${s.file}: ${s.notes.join("; ")}`);
for (const g of gates) if (!g.pass) console.log(`FAIL ${g.id} ${g.claim}`);
console.log(`Gates: ${gates.filter((g) => g.pass).length} of ${gates.length}`);
if (gates.some((g) => !g.pass)) process.exitCode = 1;
