import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ExternalLink,
  MapPin,
  CalendarDays,
  Users,
  ChevronRight,
} from "lucide-react";
import type { Game } from "./main";

type Player = {
  id: string;
  name: string;
  jersey: string | null;
  position: string;
};
type Squad = { players: Player[]; origin: string };
type Match = {
  game: Game;
  season: number;
  away: Squad;
  home: Squad;
  updated_at: string;
};
const metrics = {
  PTS: "Pontos",
  REB: "Rebotes",
  AST: "Assistências",
  MIN: "Minutos",
};
type Metric = keyof typeof metrics;
type Row = Record<Metric, number | null> & {
  id: string;
  start: string;
  team: string | null;
  opponent: string | null;
  home: boolean;
};
type Log = { games: Row[]; updated_at: string };
const date = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    ...opts,
  });
const value = (n: number | null, digits = 0) =>
  n === null
    ? "—"
    : n.toLocaleString("pt-BR", { maximumFractionDigits: digits });
const stamp = (iso: string) =>
  date(iso, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

function useFeed<T>(url: string) {
  const [result, setResult] = useState<{
    url: string;
    data: T | null;
    error: boolean;
  } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data: T = await r.json();
        if (!abort.signal.aborted) setResult({ url, data, error: false });
      })
      .catch(() => {
        if (!abort.signal.aborted) setResult({ url, data: null, error: true });
      });
    return () => abort.abort();
  }, [url, tries]);
  return {
    data: result?.url === url ? result.data : null,
    error: result?.url === url && result.error,
    retry: () => {
      setResult(null);
      setTries((t) => t + 1);
    },
  };
}
function FeedState({
  error,
  retry,
  label,
}: {
  error: boolean;
  retry: () => void;
  label: string;
}) {
  return (
    <div className="notice" role="status">
      {error ? (
        <>
          <h3>{label} indisponível na ESPN</h3>
          <button onClick={retry}>Tentar novamente</button>
        </>
      ) : (
        "Consultando a ESPN…"
      )}
    </div>
  );
}

function PlayerStats({ player, match }: { player: Player; match: Match }) {
  const query = new URLSearchParams({
    temporada: String(match.season),
    antes: match.game.starts_at,
  });
  const { data, error, retry } = useFeed<Log>(
    "/api/jogadores/" + player.id + "/historico?" + query,
  );
  const [windowSize, setWindow] = useState(5),
    [metric, setMetric] = useState<Metric>("PTS");
  const rows = data?.games.slice(0, windowSize) ?? [];
  const peak = Math.max(1, ...rows.map((g) => g[metric] ?? 0));
  return (
    <section className="athlete-body" aria-label="Histórico do atleta">
      <div className="athlete-title">
        <div>
          <small>ANÁLISE DE JOGADOR</small>
          <h2>{player.name}</h2>
          <p>
            {player.position || "Posição indisponível"}{" "}
            {player.jersey != null && " · Camisa " + player.jersey}
          </p>
        </div>
        <img
          key={player.id}
          alt=""
          src={"/api/jogadores/" + player.id + "/foto"}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      </div>
      {!data ? (
        <FeedState error={error} retry={retry} label="Histórico" />
      ) : rows.length === 0 ? (
        <div className="notice">
          <h3>Sem jogos anteriores registrados</h3>
          <p>A ESPN não retornou atuações elegíveis nesta temporada.</p>
        </div>
      ) : (
        <>
          <div className="sample-control">
            <h3>Médias por jogo</h3>
            <select
              aria-label="Quantidade de jogos"
              value={windowSize}
              onChange={(e) => setWindow(Number(e.target.value))}
            >
              <option value={5}>Últimos 5 jogos</option>
              <option value={10}>Últimos 10 jogos</option>
            </select>
          </div>
          <p className="sample-note">
            {rows.length}{" "}
            {rows.length === 1 ? "atuação anterior" : "atuações anteriores"} ao
            confronto · Temporada {match.season - 1}/
            {String(match.season).slice(-2)}
          </p>
          <div className="metric-grid">
            {(Object.keys(metrics) as Metric[]).map((key) => {
              const nums = rows
                .map((r) => r[key])
                .filter((n): n is number => n !== null);
              return (
                <button
                  key={key}
                  aria-pressed={metric === key}
                  className={metric === key ? "chosen" : ""}
                  onClick={() => setMetric(key)}
                >
                  <span>{metrics[key]}</span>
                  <strong>
                    {value(
                      nums.length
                        ? nums.reduce((a, b) => a + b, 0) / nums.length
                        : null,
                      1,
                    )}
                  </strong>
                  {nums.length !== rows.length && (
                    <small>{nums.length} válidos</small>
                  )}
                </button>
              );
            })}
          </div>
          <div className="sample-control">
            <h3>{metrics[metric]} por partida</h3>
          </div>
          <div className="form-chart">
            {rows
              .slice()
              .reverse()
              .map((r) => (
                <div key={r.id} className="chart-column">
                  <strong>{value(r[metric], 1)}</strong>
                  <div className="bar-track">
                    <div
                      style={{ height: ((r[metric] ?? 0) / peak) * 100 + "%" }}
                    />
                  </div>
                  <small>{r.opponent ?? "—"}</small>
                </div>
              ))}
          </div>
          <h3>Histórico recente</h3>
          <div className="log-scroll">
            <table className="log">
              <thead>
                <tr>
                  {[
                    "Data",
                    "Confronto",
                    "MIN",
                    "PTS",
                    "REB",
                    "AST",
                    "Súmula",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {date(r.start, { day: "2-digit", month: "2-digit" })}
                    </td>
                    <td>
                      {r.team ?? "—"} {r.home ? "×" : "@"} {r.opponent ?? "—"}
                    </td>
                    {(["MIN", "PTS", "REB", "AST"] as Metric[]).map((m) => (
                      <td key={m}>{value(r[m], 1)}</td>
                    ))}
                    <td>
                      <a
                        href={
                          "https://www.espn.com/nba/boxscore/_/gameId/" + r.id
                        }
                        target="_blank"
                        rel="noreferrer"
                        aria-label={
                          "Súmula ESPN de " +
                          date(r.start, { dateStyle: "short" })
                        }
                      >
                        ESPN <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {data && (
        <p className="sample-note updated">
          Fonte: ESPN · Consulta em {stamp(data.updated_at)} de Brasília
        </p>
      )}
    </section>
  );
}

function Analysis({ match }: { match: Match }) {
  const game = match.game;
  const [side, setSide] = useState<"away" | "home">("away"),
    [id, setId] = useState("");
  const squad = match[side],
    player = squad.players.find((p) => p.id === id) ?? squad.players[0];
  useEffect(() => {
    document.title =
      game.away.abbreviation +
      " × " +
      game.home.abbreviation +
      " · NBA Analytics 2.0";
  }, [game]);
  return (
    <>
      <section className="court">
        <span className="kicker">ANÁLISE DO CONFRONTO</span>
        <h1>
          {game.away.short} <i>×</i> {game.home.short}
        </h1>
        <div className="court-info">
          <span>
            <CalendarDays size={15} />
            {date(game.starts_at, {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            de Brasília
          </span>
          <span>
            <MapPin size={15} />
            {[game.arena, game.city].filter(Boolean).join(" · ") ||
              "Local a confirmar"}
          </span>
        </div>
      </section>
      <div className="analysis-layout">
        <aside className="squads">
          <h2>
            <Users size={20} /> Elencos
          </h2>
          <div className="club-switch">
            {(["away", "home"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={k === side}
                onClick={() => {
                  setSide(k);
                  setId("");
                }}
              >
                <small>{k === "away" ? "Visitante" : "Mandante"}</small>
                <b>{game[k].abbreviation}</b>
              </button>
            ))}
          </div>
          <p className="sample-note">
            {squad.origin} · {stamp(match.updated_at)}
          </p>
          {player && (
            <>
              <label className="mobile-select">
                Jogador
                <select
                  aria-label="Jogador"
                  value={player.id}
                  onChange={(e) => setId(e.target.value)}
                >
                  {squad.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="squad-list">
                {squad.players.map((p) => (
                  <button
                    key={p.id}
                    aria-pressed={p.id === player.id}
                    onClick={() => setId(p.id)}
                  >
                    <small>{p.jersey ?? "–"}</small>
                    <span>{p.name}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            </>
          )}
        </aside>
        {player ? (
          <PlayerStats key={player.id} player={player} match={match} />
        ) : (
          <div className="notice">
            <h3>Elenco indisponível para esta partida</h3>
          </div>
        )}
      </div>
    </>
  );
}
export function MatchPage({
  id,
  agendaHref,
}: {
  id: string;
  agendaHref: string;
}) {
  const { data, error, retry } = useFeed<Match>(
    "/api/partidas/" + encodeURIComponent(id),
  );
  return (
    <main className="match-main">
      <a className="back-agenda" href={agendaHref}>
        <ArrowLeft size={16} />
        Jogos do dia
      </a>
      {data ? (
        <Analysis match={data} />
      ) : (
        <FeedState label="Partida" error={error} retry={retry} />
      )}
    </main>
  );
}
