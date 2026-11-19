import type { Stats } from "./playerMetrics";
import { outcome, type Market } from "./lineHistory";

type Props = { rows: Stats[]; metric: Market; line: number; side: "over" | "under" };

export function LineMarks({ rows, metric, line, side }: Props) {
  return <div className="radar-marks" aria-hidden="true">{rows.map((row, index) => {
          const value = row[metric];
          const result = outcome(value, line);
          const hit = result === side;
          const neutral = result === "push" || result === "missing";
          return <i key={index} className={neutral ? "neutral" : hit ? "hit" : "miss"}
            title={`Jogo ${index + 1} · ${value ?? "—"} ${metric} · ${result === "push" ? "Igual à linha" : result === "missing" ? "Sem dado" : hit ? "Bateu" : "Não bateu"}`}>
            {neutral ? "–" : hit ? "✓" : "×"}
          </i>;
        })}</div>;
}
