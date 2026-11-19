import { useId, useState } from "react";
import { ChevronDown, Flame } from "lucide-react";
import { useFeed } from "./useFeed";
import "./top-three.css";

const categories = {
  PRA: "Geral",
  PTS: "Pontos",
  AST: "Assistências",
  REB: "Rebotes",
};
type Category = keyof typeof categories;
type Player = {
  id: string;
  name: string;
  team: string;
  average: number;
  status: string;
  status_note?: string;
};
type Highlights = {
  rankings: Record<Category, Player[]>;
  eligible: Record<Category, number>;
  partial: boolean;
};

function Leaders({ gameId }: { gameId: string }) {
  const [category, select] = useState<Category>("PRA");
  const { data, error, retry } = useFeed<Highlights>(
    "/api/partidas/" + gameId + "/destaques",
    true,
  );
  if (!data)
    return (
      <div className="heat-state" role="status">
        {error ? (
          <>
            Ranking indisponível.{" "}
            <button onClick={retry}>Tentar novamente</button>
          </>
        ) : (
          "Consultando o histórico dos dois elencos…"
        )}
      </div>
    );
  const leaders = data.rankings[category];
  return (
    <div className="heat-body">
      <div
        className="heat-filters"
        role="group"
        aria-label="Fundamento do ranking"
      >
        {(Object.keys(categories) as Category[]).map((k) => (
          <button
            key={k}
            aria-pressed={k === category}
            onClick={() => select(k)}
          >
            {categories[k]}
          </button>
        ))}
      </div>
      <p className="heat-caption">
        {category === "PRA"
          ? "Pontos + rebotes + assistências"
          : categories[category]}{" "}
        por jogo · Últimas 5 atuações antes do confronto
      </p>
      {leaders.length ? (
        <ol className="heat-leaders">
          {leaders.map((p, i) => (
            <li key={p.id}>
              <span className="heat-rank">{i + 1}</span>
              <div>
                <strong>{p.name}</strong>
                <small>
                  {p.team} · Situação:{" "}
                  {(p.status ?? "Disponibilidade não confirmada").toLocaleLowerCase("pt-BR")}
                </small>
                {p.status === "Disponibilidade não confirmada" && p.status_note && <small>{p.status_note}</small>}
              </div>
              <b>
                {p.average.toLocaleString("pt-BR", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}{" "}
                <small>{category}</small>
              </b>
            </li>
          ))}
        </ol>
      ) : (
        <p className="heat-caption">
          Nenhum atleta com cinco atuações válidas neste fundamento.
        </p>
      )}
      <p className="heat-caption">
        {data.eligible[category]} atletas com cinco atuações válidas · Estatísticas da ESPN
        {data.partial ? " · Ranking parcial: há dados indisponíveis." : ""}
      </p>
    </div>
  );
}
export function TopThree({
  gameId,
  expanded = false,
}: {
  gameId: string;
  expanded?: boolean;
}) {
  const [open, setOpen] = useState(expanded);
  const content = useId();
  return (
    <section className={"heat " + (expanded ? "heat-full" : "heat-card")}>
      <button
        className="heat-toggle"
        aria-expanded={open}
        aria-controls={content}
        onClick={() => setOpen(!open)}
      >
        <Flame size={17} />
        <strong>Top 3 da partida</strong>
        <ChevronDown className={open ? "flipped" : ""} size={16} />
      </button>
      <div id={content} hidden={!open}>
        {open && <Leaders gameId={gameId} />}
      </div>
    </section>
  );
}
