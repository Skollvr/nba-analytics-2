export const labels = {
  PTS: "Pontos",
  REB: "Rebotes",
  AST: "Assistências",
  MIN: "Minutos",
  FGM: "Cestas de quadra",
  FGA: "Tentativas de quadra",
  "FG%": "Aproveitamento FG",
  "3PM": "Cestas de três",
  "3PA": "Tentativas de três",
  "3P%": "Aproveitamento de três",
  "2FGA": "Tentativas de dois pontos",
  "2FGM": "Cestas de dois pontos",
  FTM: "Lances livres feitos",
  FTA: "Lances livres tentados",
  "FT%": "Aproveitamento nos lances livres",
  PRA: "Pontos + rebotes + assistências",
  STL: "Roubos de bola",
  BLK: "Tocos",
  TO: "Desperdícios",
};
export const groups = {
  Resumo: ["PTS", "REB", "AST", "MIN"],
  Arremessos: ["FGM", "FGA", "FG%", "2FGM", "2FGA", "3PM", "3PA", "3P%", "FTM", "FTA", "FT%"],
  Complementares: ["PRA", "STL", "BLK", "TO"],
} as const;
export type Metric = keyof typeof labels;
const ratios = {
  "FG%": ["FGM", "FGA"],
  "3P%": ["3PM", "3PA"],
  "FT%": ["FTM", "FTA"],
} as const;
type Percentage = keyof typeof ratios;
export type Stats = Partial<Record<Exclude<Metric, Percentage>, number | null>>;
export function isRatio(metric: Metric): metric is Percentage {
  return metric in ratios;
}
export function summarize(rows: Stats[], metric: Metric) {
  let sum = 0,
    denominator = 0,
    valid = 0;
  for (const row of rows) {
    if (isRatio(metric)) {
      const [hits, tries] = ratios[metric];
      const made = row[hits],
        attempts = row[tries];
      if (made == null || attempts == null) continue;
      sum += 100 * made;
      denominator += attempts;
    } else {
      const n = row[metric];
      if (n == null) continue;
      sum += n;
      denominator++;
    }
    valid++;
  }
  return { mean: denominator ? sum / denominator : null, valid };
}
export function formatted(n: number | null | undefined, percent = false) {
  return n == null
    ? "—"
    : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) +
        (percent ? "%" : "");
}
