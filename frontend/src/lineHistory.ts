import type { Stats } from "./playerMetrics";

export const markets = ["PTS", "REB", "AST", "PRA", "3PM", "FGA", "3PA", "2FGA", "2FGM"] as const;
export type Market = typeof markets[number];

export function lineHistory(rows: Stats[], metric: Market, line: number) {
  let over = 0, under = 0, push = 0;
  for (const row of rows) {
    const value = row[metric];
    if (value == null || !Number.isFinite(value)) continue;
    if (value > line) over++;
    else if (value < line) under++;
    else push++;
  }
  return { over, under, push, valid: over + under + push };
}
