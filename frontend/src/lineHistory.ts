import type { Stats } from "./playerMetrics";

export const markets = ["PTS", "REB", "AST", "PRA", "3PM", "FGA", "3PA", "2FGA", "2FGM"] as const;
export type Market = typeof markets[number];

export function outcome(value: number | null | undefined, line: number) {
  if (value == null || !Number.isFinite(value)) return "missing";
  if (value > line) return "over";
  if (value < line) return "under";
  return "push";
}

export function lineHistory(rows: Stats[], metric: Market, line: number) {
  const counts = { over: 0, under: 0, push: 0, valid: 0 };
  for (const row of rows) {
    const result = outcome(row[metric], line);
    if (result !== "missing") {
      counts[result]++;
      counts.valid++;
    }
  }
  return counts;
}
