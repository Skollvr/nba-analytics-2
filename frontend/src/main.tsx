import { TopThree } from "./TopThree";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Globe2,
  ListFilter,
  MapPin,
  Radio,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./style.css";
import { MatchPage } from "./MatchPage";
import "./match.css";

type Team = {
  name: string;
  short: string;
  abbreviation: string;
  city: string;
  logo: string | null;
  score: number | null;
};
export type Game = {
  id: string;
  starts_at: string;
  away: Team;
  home: Team;
  status: string;
  period: number | null;
  clock: string;
  arena: string;
  city: string;
};
type Schedule = {
  date: string;
  games: Game[];
  source: string;
  updated_at: string;
  partial: boolean;
};
const tz = "America/Sao_Paulo";
const format = (d: Date | string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: tz, ...options }).format(
    new Date(d),
  );
const time = (d: string) => format(d, { hour: "2-digit", minute: "2-digit" });
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date());
const atNoon = (day: string) => new Date(day + "T15:00:00Z");
const shift = (day: string, offset: number) => {
  const d = atNoon(day);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
function urlDay() {
  const v = new URLSearchParams(location.search).get("data");
  return v &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(+atNoon(v)) &&
    shift(v, 0) === v
    ? v
    : today();
}
const statusName: Record<string, string> = {
  scheduled: "Agendado",
  live: "Ao vivo",
  final: "Encerrado",
  postponed: "Adiado",
  canceled: "Cancelado",
  suspended: "Suspenso",
  delayed: "Atrasado",
  unknown: "A confirmar",
};

function Logo({ team }: { team: Team }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [team.logo]);
  return (
    <span className="team-logo">
      {team.logo && !failed ? (
        <img src={team.logo} alt="" onError={() => setFailed(true)} />
      ) : (
        <b>{team.abbreviation}</b>
      )}
    </span>
  );
}
function Badge({ game }: { game: Game }) {
  return (
    <span className={"badge " + game.status}>
      <i />
      {statusName[game.status] || "A confirmar"}
    </span>
  );
}
function TeamRow({ team, scores }: { team: Team; scores: boolean }) {
  return (
    <div className="team-row">
      <Logo team={team} />
      <div className="team-name">
        <small>{team.city}</small>
        <strong>{team.short}</strong>
      </div>
      <span className={scores ? "score" : "abbr"}>
        {scores ? (team.score ?? "–") : team.abbreviation}
      </span>
    </div>
  );
}
function Card({ game, open }: { game: Game; open: () => void }) {
  const scores = ["live", "final", "suspended"].includes(game.status);
  return (
    <article className="card">
      <div className="card-head">
        <span className="game-time">
          <Clock3 size={14} />
          {time(game.starts_at)}
        </span>
        <Badge game={game} />
      </div>
      <div className="roster">
        <TeamRow team={game.away} scores={scores} />
        <TeamRow team={game.home} scores={scores} />
      </div>
      <TopThree gameId={game.id} />
      <button
        className="card-foot"
        onClick={open}
        aria-label={"Ver confronto: " + game.away.name + " e " + game.home.name}
      >
        <span>
          <MapPin size={14} />
          {game.arena || "Local a confirmar"}
        </span>
        <span className="round-arrow">
          <ArrowRight size={16} />
        </span>
      </button>
    </article>
  );
}
function Details({ game, close }: { game: Game; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const box = ref.current!;
    box.showModal();
    return () => box.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-labelledby="detail-title"
    >
      <div className="detail">
        <div className="detail-head">
          <span className="kicker">DETALHES DO CONFRONTO</span>
          <button
            className="icon-btn"
            autoFocus
            aria-label="Fechar"
            onClick={close}
          >
            <X size={19} />
          </button>
        </div>
        <h2 id="detail-title">
          {game.away.abbreviation} <em>×</em> {game.home.abbreviation}
        </h2>
        <Badge game={game} />{" "}
        {game.status === "live" && game.period ? (
          <span>
            {game.period}º período · {game.clock}
          </span>
        ) : null}
        {[game.away, game.home].map((team, i) => (
          <div className="detail-team" key={i}>
            <small>{i ? "Mandante" : "Visitante"}</small>
            <TeamRow
              team={team}
              scores={["live", "final", "suspended"].includes(game.status)}
            />
          </div>
        ))}
        <p>
          <CalendarDays size={16} />
          {format(game.starts_at, { day: "numeric", month: "long" })} ·{" "}
          {time(game.starts_at)} de Brasília
        </p>
        <p>
          <MapPin size={16} />
          {[game.arena, game.city].filter(Boolean).join(" · ") ||
            "Local a confirmar"}
        </p>
        <a
          className="analyze-btn"
          href={`/?data=${game.starts_at.slice(0, 10)}&partida=${game.id}`}
        >
          Analisar confronto <ArrowRight size={17} />
        </a>
      </div>
    </dialog>
  );
}
function DateBar({
  day,
  select,
}: {
  day: string;
  select: (d: string) => void;
}) {
  return (
    <div className="date-bar">
      <button
        className="icon-btn step"
        aria-label="Dia anterior"
        onClick={() => select(shift(day, -1))}
      >
        <ChevronLeft />
      </button>
      <div className="days">
        {[-3, -2, -1, 0, 1, 2, 3].map((offset) => {
          const date = shift(day, offset);
          const label =
            date === today()
              ? "Hoje"
              : format(atNoon(date), { weekday: "short" }).replace(".", "");
          return (
            <button
              key={date}
              className={
                "day " +
                (offset === 0 ? "current " : "") +
                (Math.abs(offset) > 1 ? "outer" : "")
              }
              aria-pressed={offset === 0}
              aria-label={format(atNoon(date), { dateStyle: "full" })}
              onClick={() => select(date)}
            >
              <span>{label}</span>
              <b>
                {format(atNoon(date), { day: "2-digit", month: "short" })
                  .replace(" de ", " ")
                  .replace(".", "")}
              </b>
            </button>
          );
        })}
      </div>
      <button
        className="icon-btn step"
        aria-label="Próximo dia"
        onClick={() => select(shift(day, 1))}
      >
        <ChevronRight />
      </button>
      <label className="date-picker">
        <CalendarDays size={17} />
        <span>Calendário</span>
        <input
          aria-label="Escolher data"
          type="date"
          value={day}
          onChange={(e) => {
            if (e.target.value) select(e.target.value);
          }}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker();
            } catch {
              /* Native control remains available. */
            }
          }}
        />
      </label>
    </div>
  );
}
const filters = [
  ["all", "Todos"],
  ["scheduled", "Agendados"],
  ["live", "Ao vivo"],
  ["final", "Encerrados"],
];
function Header({ agendaHref }: { agendaHref: string }) {
  return (
    <header>
      <div className="header-inner">
        <a className="brand" href="/" aria-label="NBA Analytics 2.0, início">
          <img src="/bola.svg" alt="" />
          <span>
            NBA <b>Analytics</b>
          </span>
          <sup>2.0</sup>
        </a>
        <a href={agendaHref} className="active-nav">
          <CalendarDays size={15} />
          Agenda
        </a>
        <span className="zone">
          <Globe2 size={15} /> Horário de Brasília
        </span>
      </div>
    </header>
  );
}

function App() {
  const [day, setDay] = useState(urlDay),
    [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<Schedule | null>(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all"),
    [detail, setDetail] = useState<Game | null>(null);
  function select(next: string) {
    if (next === day) return;
    const url = new URL(location.href);
    url.searchParams.set("data", next);
    history.pushState(null, "", url);
    setDay(next);
  }
  useEffect(() => {
    const back = () => setDay(urlDay());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    setFilter("all");
    setDetail(null);
  }, [day]);
  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    setLoading(true);
    setError(false);
    fetch("/api/agenda?data=" + day, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw Error("Agenda indisponível");
        const result: Schedule = await res.json();
        if (active) setData(result);
      })
      .catch(() => {
        if (active) {
          setError(true);
          setData(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      abort.abort();
    };
  }, [day, refresh]);
  const current = data?.date === day ? data : null;
  const games = current?.games ?? [],
    visible = games.filter((g) => filter === "all" || g.status === filter);
  const focus =
    games.find((g) => g.status === "live") ||
    games.find((g) => g.status === "scheduled") ||
    games[0];
  function resetToday() {
    if (day === today()) setRefresh((x) => x + 1);
    else select(today());
  }
  return (
    <>
      <Header agendaHref="#partidas" />

      <main>
        <section className="hero">
          <div className="hero-text">
            <span className="hero-label">
              <i />{" "}
              {format(atNoon(day), { weekday: "long" }).toLocaleUpperCase(
                "pt-BR",
              )}
            </span>
            <h1>
              Jogos do dia<span>.</span>
            </h1>
            <p>
              {format(atNoon(day), {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>
          {focus && (
            <button className="featured" onClick={() => setDetail(focus)}>
              <span className="feature-label">
                {focus.status === "live" ? (
                  <Radio size={14} />
                ) : (
                  <Activity size={14} />
                )}{" "}
                {focus.status === "live"
                  ? "Em quadra"
                  : focus.status === "scheduled"
                    ? "Primeiro jogo agendado"
                    : "Confronto da rodada"}
              </span>
              <strong>
                {focus.away.abbreviation} <i>×</i> {focus.home.abbreviation}
              </strong>
              <span>
                {time(focus.starts_at)} <span className="feature-dot">·</span>{" "}
                {focus.arena || "Ver confronto"} <ArrowRight size={14} />
              </span>
            </button>
          )}
        </section>
        <DateBar day={day} select={select} />
        <section id="partidas">
          <div className="section-head">
            <div className="section-title">
              <div className="accent" />
              <h2>Partidas da rodada</h2>
              {current && (
                <span className="count">
                  {games.length.toString().padStart(2, "0")}
                </span>
              )}
            </div>
            <button
              className="refresh"
              disabled={loading}
              onClick={() => setRefresh((x) => x + 1)}
            >
              <RefreshCw size={14} className={loading ? "spin" : ""} />{" "}
              Atualizar
            </button>
          </div>
          <div className="toolbar">
            <div className="filters" aria-label="Filtrar por situação">
              {filters.map(([key, title]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  aria-pressed={filter === key}
                  className={filter === key ? "on" : ""}
                >
                  {key === "all" ? (
                    <ListFilter size={14} />
                  ) : key === "live" ? (
                    <i />
                  ) : null}
                  {title}
                </button>
              ))}
            </div>
            {day !== today() && (
              <button className="today" onClick={resetToday}>
                Voltar para hoje
              </button>
            )}
          </div>
          {current?.partial && (
            <p role="status" className="partial">
              <TriangleAlert size={16} />A ESPN respondeu parcialmente. Pode
              haver outras partidas.
            </p>
          )}
          {loading && !current ? (
            <div className="notice" role="status">
              <RefreshCw className="spin" /> Consultando a agenda…
            </div>
          ) : error ? (
            <div className="notice" role="alert">
              <TriangleAlert />
              <h3>Agenda indisponível</h3>
              <p>Não foi possível consultar a ESPN para esta data.</p>
              <button onClick={() => setRefresh((x) => x + 1)}>
                Tentar novamente
              </button>
            </div>
          ) : visible.length ? (
            <div className="cards">
              {visible.map((g) => (
                <Card key={g.id} game={g} open={() => setDetail(g)} />
              ))}
            </div>
          ) : (
            <div className="notice">
              <CalendarDays />
              <h3>
                {games.length
                  ? "Nenhuma partida com esse filtro"
                  : "Nenhum jogo nesta data"}
              </h3>
              <button
                onClick={() =>
                  games.length ? setFilter("all") : select(shift(day, 1))
                }
              >
                {games.length ? "Mostrar todos" : "Ver dia seguinte"}
              </button>
            </div>
          )}
        </section>
        <footer>
          <span>
            <i />
            Fonte: ESPN
          </span>
          {current && (
            <span>
              <Check size={14} /> Consulta às {time(current.updated_at)} de
              Brasília
            </span>
          )}
        </footer>
      </main>
      {detail && <Details game={detail} close={() => setDetail(null)} />}
    </>
  );
}
const matchId = new URLSearchParams(location.search).get("partida");
const agendaHref = "/?data=" + urlDay();
createRoot(document.getElementById("root")!).render(
  matchId ? (
    <>
      <Header agendaHref={agendaHref} />
      <MatchPage id={matchId} agendaHref={agendaHref} />
    </>
  ) : (
    <App />
  ),
);
