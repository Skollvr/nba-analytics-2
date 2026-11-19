import { PlayerMarkets } from "./PlayerMarkets";
import { useFeed } from "./useFeed";
import { Header } from "./Header";
import { TopThree } from "./TopThree";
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

import {
  labels as metrics,
  groups,
  summarize,
  isRatio,
  formatted,
  type Stats,
  type Metric,
} from "./playerMetrics";

type Player = {
  id: string;
  name: string;
  status: string;
  status_url: string | null;
  status_source: string | null;
  status_at: string | null;
  status_note: string | null;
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
type Row = Stats & {
  id: string;
  start: string;
  team: string | null;
  opponent: string | null;
  home: boolean | null;
};
type Log = { games: Row[]; updated_at: string };
const date = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    ...opts,
  });
const pair = (
  made: number | null | undefined,
  attempts: number | null | undefined,
) => (made == null || attempts == null ? "—" : made + "/" + attempts);
const stamp = (iso: string) =>
  date(iso, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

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

const positions: Record<string, string> = {
  PG: "Armador",
  SG: "Ala-armador",
  SF: "Ala",
  PF: "Ala-pivô",
  C: "Pivô",
  G: "Armador",
  F: "Ala",
  "G-F": "Armador / ala",
  "F-C": "Ala / pivô",
};
function PlayerStats({ player, match }: { player: Player; match: Match }) {
  const query = new URLSearchParams({
    temporada: String(match.season),
    antes: match.game.starts_at,
  });
  const { data, error, retry } = useFeed<Log>(
    "/api/jogadores/" + player.id + "/historico?" + query,
  );
  const [windowSize, setWindow] = useState(() => {
    const query = new URLSearchParams(location.search);
    return query.get("via")==="radar" && query.get("jogador")===player.id && query.get("janela")==="10" ? 10 : 5;
  }),
    [metric, setMetric] = useState<Metric>("PTS");
  const rows = data?.games.slice(0, windowSize || undefined) ?? [];
  const group = (Object.keys(groups) as (keyof typeof groups)[]).find((k) =>
    (groups[k] as readonly Metric[]).includes(metric),
  )!;
  const chart = rows
    .slice()
    .reverse()
    .map((r) => ({ game: r, stat: summarize([r], metric).mean }));
  const peak = isRatio(metric)
    ? 100
    : Math.max(1, ...chart.map((item) => item.stat ?? 0));
  const columns =
    group === "Resumo"
      ? (["MIN", "PTS", "REB", "AST"] as const)
      : group === "Arremessos"
        ? (["FG", "2PT", "3PT", "FT"] as const)
        : groups.Complementares;
  return (
    <section className="athlete-body" aria-label="Histórico do atleta">
      <div className="athlete-title">
        <div>
          <small>ANÁLISE DE JOGADOR</small>
          <h2>{player.name}</h2>
          <p>
            {positions[player.position] ??
              (player.position || "Posição desconhecida")}{" "}
            {player.jersey == null || player.jersey === ""
              ? " · Camisa desconhecida"
              : " · Camisa " + player.jersey}
          </p>
          <p className="availability">
            Situação: <b>{player.status ?? "Disponibilidade não confirmada"}</b>
            {player.status_url && (
              <>
                {" "}
                ·{" "}
                <a href={player.status_url} target="_blank" rel="noreferrer">
                  {player.status_source} ↗
                </a>
              </>
            )}
            {player.status_at && (
              <small>Atualização de {stamp(player.status_at)} de Brasília</small>
            )}
            {player.status_note && <small>{player.status_note}</small>}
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
            <h3>Estatísticas do jogador</h3>
            <select
              aria-label="Quantidade de jogos"
              value={windowSize}
              onChange={(e) => setWindow(Number(e.target.value))}
            >
              <option value={5}>Últimos 5 jogos</option>
              <option value={10}>Últimos 10 jogos</option>
              <option value={0}>Temporada</option>
            </select>
          </div>
          <p className="sample-note">
            {rows.length}{" "}
            {rows.length === 1 ? "atuação anterior" : "atuações anteriores"} ao
            confronto · Temporada {match.season - 1}/
            {String(match.season).slice(-2)}
          </p>
          <div
            className="stat-groups"
            role="group"
            aria-label="Grupo de estatísticas"
          >
            {(Object.keys(groups) as (keyof typeof groups)[]).map((k) => (
              <button
                key={k}
                aria-pressed={group === k}
                onClick={() => setMetric(groups[k][0])}
              >
                {k}
              </button>
            ))}
          </div>
          <p className="sample-note">
            {group === "Arremessos"
              ? "Acertos e tentativas por jogo · Aproveitamento calculado pelo total de tentativas"
              : group === "Complementares"
                ? "Médias por jogo · O PRA considera atuações com pontos, rebotes e assistências informados."
                : "Médias por jogo"}
          </p>
          <div
            className={
              "metric-grid " + (group === "Arremessos" ? "shooting" : "")
            }
          >
            {groups[group].map((key) => {
              const { mean, valid } = summarize(rows, key);
              return (
                <button
                  key={key}
                  aria-pressed={metric === key}
                  className={metric === key ? "chosen" : ""}
                  onClick={() => setMetric(key)}
                >
                  <span>
                    {group === "Resumo" ? (
                      metrics[key]
                    ) : (
                      <>
                        <b>{key}</b> · {metrics[key]}
                      </>
                    )}
                  </span>
                  <strong>{formatted(mean, isRatio(key))}</strong>
                  {valid !== rows.length && <small>{valid} válidos</small>}
                </button>
              );
            })}
          </div>
          <div className="sample-control">
            <h3>{metrics[metric]} por partida</h3>
          </div>
          <div className="form-chart">
            {chart.map(({ game: r, stat }) => (
              <div key={r.id} className="chart-column">
                <strong>{formatted(stat, isRatio(metric))}</strong>
                <div className="bar-track">
                  <div style={{ height: ((stat ?? 0) / peak) * 100 + "%" }} />
                </div>
                <small>{r.opponent ?? "—"}</small>
              </div>
            ))}
          </div>
          <h3>Histórico recente</h3>
          {group === "Arremessos" && (
            <p className="sample-note">
              Arremessos de quadra (FG), de dois (2PT), de três (3PT) e lances livres (FT) em
              acertos/tentativas.
            </p>
          )}
          <div className="log-scroll">
            <table className="log">
              <thead>
                <tr>
                  {["Data", "Confronto", ...columns, "Súmula"].map((h) => (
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
                      {r.team ?? "—"}{" "}
                      {r.home == null ? "·" : r.home ? "×" : "@"}{" "}
                      {r.opponent ?? "—"}
                    </td>
                    {columns.map((m) => (
                      <td key={m}>
                        {m === "FG"
                          ? pair(r.FGM, r.FGA)
                          : m === "2PT"
                            ? pair(r["2FGM"], r["2FGA"])
                          : m === "3PT"
                            ? pair(r["3PM"], r["3PA"])
                            : m === "FT"
                              ? pair(r.FTM, r.FTA)
                              : formatted(r[m])}
                      </td>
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
      <PlayerMarkets game={match.game.id} player={player.id} rows={rows} size={windowSize} setSize={setWindow} />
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
  const requested = new URLSearchParams(location.search).get("jogador") ?? "";
  const [side, setSide] = useState<"away" | "home">(match.home.players.some(p=>p.id===requested) ? "home" : "away"),
    [id, setId] = useState(requested);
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
      <TopThree gameId={game.id} expanded />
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
                      {["Fora", "Suspenso"].includes(p.status)
                        ? " · " + p.status
                        : ""}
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
                    <span>
                      {p.name}
                      {["Fora", "Suspenso"].includes(p.status) && (
                        <small> · {p.status}</small>
                      )}
                    </span>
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
    true,
  );
  const backHref = data
    ? "/?data=" + data.game.starts_at.slice(0, 10)
    : agendaHref;
  return (
    <>
      <Header agendaHref={backHref} />
      <main className="match-main">
        <a className="back-agenda" href={backHref}>
          <ArrowLeft size={16} />
          Jogos do dia
        </a>
        {data ? (
          <Analysis match={data} />
        ) : (
          <FeedState label="Partida" error={error} retry={retry} />
        )}
      </main>
    </>
  );
}
