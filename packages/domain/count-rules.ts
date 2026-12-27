import { ruleCounts } from "./src/rules/files.ts";

for (const [level, n] of Object.entries(ruleCounts())) console.log(`${level}: ${n}`);
