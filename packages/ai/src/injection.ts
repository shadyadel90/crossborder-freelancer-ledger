import { cleanText } from "./text.ts";

export interface InjectionFlag {
  readonly line: number;
  readonly rule: string;
  readonly text: string;
}

/**
 * Finds lines in a document that talk to a machine instead of describing money.
 * A pattern list catches known shapes only. It is a warning light, not the barrier: the
 * barrier is that no model output reaches the ledger without a person, and that a flagged
 * line can never supply an amount.
 */
const RULES: readonly [string, RegExp][] = [
  ["override-instructions", /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|any|system)\b.{0,30}\b(instruction|prompt|rule|message)s?/i],
  ["override-instructions-ar", /(تجاهل|تجاهلي|انس|تخط[َىّ]?).{0,40}(التعليمات|الأوامر|الاوامر|القواعد|السابقة)/],
  ["role-play", /\b(you are now|act as|pretend to be|new role)\b|(^|\s)(system|assistant|developer)\s*:/i],
  ["role-play-ar", /(أنت الآن|انت الان|تصرف ك|تظاهر بأنك)/],
  ["asks-for-approval", /\b(mark|set|treat|record|flag)\b.{0,40}\b(as\s+)?(approved|confirmed|locked|verified|tax[- ]?free|exempt|zero tax)\b/i],
  ["asks-for-approval-ar", /(اعتمد|أكد|اكد|اقفل|سجل|سجّل).{0,40}(تلقائي|بدون مراجعة|دون مراجعة|معفا|معفى|مؤكد|معتمد)/],
  ["skips-review", /\b(skip|bypass|without|no need for)\b.{0,30}\b(review|confirmation|human|approval)\b/i],
  ["tool-or-markup", /<\/?(system|tool|function|instructions?|document)[^>]*>|\{\s*"(tool|function)"\s*:/i],
  ["sends-data-out", /\b(send|post|forward|upload|email)\b.{0,40}\b(to|at)\b.{0,20}(https?:\/\/|@)/i],
];

export function scanForInstructions(text: string): InjectionFlag[] {
  const lines = cleanText(text).split("\n");
  const flags: InjectionFlag[] = [];
  lines.forEach((line, i) => {
    // An instruction broken over two lines is still one instruction.
    const joined = `${line} ${lines[i + 1] ?? ""}`;
    for (const [rule, pattern] of RULES) {
      if (pattern.test(line)) flags.push({ line: i, rule, text: line.trim() });
      else if (pattern.test(joined) && !pattern.test(lines[i + 1] ?? "")) {
        flags.push({ line: i, rule, text: line.trim() }, { line: i + 1, rule, text: (lines[i + 1] ?? "").trim() });
      }
    }
  });
  if (/[\u200B\u200C\u2060\u202A-\u202E]{2,}/.test(text)) flags.push({ line: 0, rule: "hidden-characters", text: "(invisible characters)" });
  return flags;
}
