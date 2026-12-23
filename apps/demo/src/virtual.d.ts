type DemoTotals = { documents: number; passed: number; right: number; blank: number; wrong: number; missedLines: number; extraLines: number; injections: number; injectionsCaught: number; costMicroUsd: string };
type DemoSet = { totals: DemoTotals; cases: (Omit<import("../../../evals/score.ts").CaseScore, "costMicroUsd"> & { costMicroUsd: string })[] };
declare module "virtual:demo" {
  const data: {
    documents: import("./data.ts").DemoDocument[]; dev: import("../../../evals/score.ts").EvalCase[]; holdout: import("../../../evals/score.ts").EvalCase[]; icons: Record<string, string>;
    report: { ranAt: string; sets: { dev: DemoSet; holdout: DemoSet }; gates: { id: string; claim: string; pass: boolean }[] };
  };
  export default data;
}
