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

export const radarPeriods = [
  { label: "5 recentes", start: 0, end: 5 },
  { label: "5 anteriores", start: 5, end: 10 },
  { label: "Últimos 10", start: 0, end: 10 },
] as const;

export function radarSamples<T extends Stats>(history: T[], metric: Market, line: number) {
  return radarPeriods.map(({ label, start, end }) => {
    const rows = history.slice(start, end);
    return { label, rows, ...lineHistory(rows, metric, line), size: end - start };
  });
}
