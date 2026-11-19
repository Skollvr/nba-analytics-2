import { useMemo, useState } from "react";
import { ArrowUpRight, Radar as RadarIcon } from "lucide-react";
import { Header } from "./Header";
import type { Game } from "./main";
import { labels } from "./playerMetrics";
import { outcome, radarPeriods, radarSamples, radarTrend, type Market } from "./lineHistory";
import { LineMarks } from "./LineMarks";
import { useFeed } from "./useFeed";
import { useRadarLines, type Appearance, type Offer } from "./useRadarLines";
import "./radar.css";

const metrics: Market[] = ["PTS","REB","AST","PRA","3PM"];
type Side = "over" | "under";
const date = new Intl.DateTimeFormat("pt-BR", { timeZone:"America/Sao_Paulo", day:"2-digit", month:"2-digit" });
const time = new Intl.DateTimeFormat("pt-BR", { timeZone:"America/Sao_Paulo", hour:"2-digit", minute:"2-digit" });

function Sample({ sample, offer, side }: {
  sample: ReturnType<typeof radarSamples<Appearance>>[number]; offer: Offer; side: Side;
}) {
  const { quote, name } = offer;
  if (!sample.rows.length) return <span>Sem amostra</span>;
  return <details className="radar-details">
    <summary aria-label={`Conferir ${sample.label} de ${name}, ${side}, ${sample[side]} de ${sample.valid} válidos`}>
      <b>{sample.valid ? sample[side]+"/"+sample.valid : "Sem dado"}</b>
      <LineMarks rows={sample.rows} metric={quote.metric} line={quote.line} side={side}/>
    </summary>
    <ul>{sample.rows.map(row => {
      const result = outcome(row[quote.metric], quote.line);
      return <li key={row.id}>{date.format(new Date(row.start))} · {row.opponent ?? "—"} · <strong>{row[quote.metric] ?? "—"} {quote.metric}</strong> · {result === "missing" ? "Sem dado" : result === "push" ? "Igual" : result === side ? "Bateu" : "Não bateu"}</li>;
    })}</ul>
  </details>;
}

function Ranking({ games, metric, book, side, period, complete, day }: {
  games: Game[]; metric: Market; book: string; side: Side; period: number; complete: boolean; day: string;
}) {
  const { batch, notices, retry } = useRadarLines(games, metric, book);
  const [limit, setLimit] = useState(12);
  const rows = (batch?.offers ?? []).map(offer => {
    const history = batch?.rows.get(offer.historyUrl);
    const samples = radarSamples(history ?? [], metric, offer.quote.line);
    const selected = samples[period];
    return { offer, samples, loaded: !!history, valid: selected.valid, size: selected.size,
      frequency: selected.valid ? selected[side] / selected.valid : -1 };
  }).filter(row => !complete || row.valid === row.size)
    .sort((a,b) => b.frequency - a.frequency || b.valid - a.valid || a.offer.name.localeCompare(b.offer.name, "pt-BR") ||
      a.offer.quote.line - b.offer.quote.line);
  return <section className="radar-game">
    <div className="radar-game-head"><h2>{side === "over" ? "Over" : "Under"} · {radarPeriods[period].label}</h2>
      {batch && <small>{rows.length} {rows.length === 1 ? "linha" : "linhas"}</small>}</div>
    {notices.map(n => <p key={n}>{n}</p>)}
    {!!batch?.failed && <p>Históricos indisponíveis: {batch.failed}.</p>}
    {(notices.length > 0 || !!batch?.failed) && <button onClick={retry}>Tentar consulta novamente</button>}
    {!batch ? <p role="status">Consultando linhas e históricos da rodada…</p> :
      !rows.length ? <p>{complete && batch.offers.length ? "Nenhuma linha com amostra completa neste período." : "Sem linha disponível para esta seleção."}</p> :
      <table className="ranking-table"><thead><tr><th>Jogador</th><th>Linha</th>{radarPeriods.map(p => <th key={p.label}>{p.label}</th>)}</tr></thead>
        <tbody>{rows.slice(0,limit).map(({offer,samples,loaded}) => {
          const { quote, game, name, team } = offer;
          const [recent, previous] = samples;
          const trend = radarTrend(previous, recent, side);
          const tally = (hits: number, valid: number) => valid ? hits + "/" + valid : "—";
          const href = "/?" + new URLSearchParams({ partida:game.id, data:day, jogador:quote.player,
            fundamento:metric, casa:book, linha:String(quote.line), janela:period === 0 ? "5" : "10", via:"radar" }) + "#linhas";
          return <tr key={[game.id,quote.player,quote.line].join("-")}>
            <th scope="row"><a href={href}>{name} <ArrowUpRight size={13}/></a><small>{team} · {game.away.abbreviation} × {game.home.abbreviation} · {time.format(new Date(game.starts_at))}</small>
              {loaded && <details className="radar-trend" name="radar-player-trend" data-tone={trend.tone}>
                <summary>{trend.label} · <span style={{whiteSpace:"nowrap"}}>{tally(previous[side],previous.valid)} → {tally(recent[side],recent.valid)}</span></summary>
                <p><strong>{side === "over" ? "Over" : "Under"}</strong> · 5 anteriores → 5 recentes<br/>
                  {trend.reason}</p>
              </details>}</th>
            <td className="ranking-line"><b>{quote.line.toLocaleString("pt-BR")}</b><small>{metric}</small></td>
            {samples.map((sample,i) => <td key={sample.label} data-period={sample.label} className={i === period ? "ranking-selected" : ""}>
              {loaded ? <Sample sample={sample} offer={offer} side={side}/> : "Indisponível"}</td>)}
          </tr>;
        })}</tbody></table>}
    {rows.length > limit && <button className="more-lines" onClick={() => setLimit(limit + 12)}>Mostrar mais linhas ({rows.length-limit})</button>}
  </section>;
}

export function Radar({day}:{day:string}) {
  const schedule = useFeed<{games:Game[]; partial:boolean}>("/api/agenda?data="+day);
  const games = useMemo(() => schedule.data?.games.filter(g => g.status === "scheduled") ?? [], [schedule.data]);
  const [metric,setMetric] = useState<Market>("PTS"), [book,setBook] = useState("BetMGM");
  const [side,setSide] = useState<Side>("over"), [period,setPeriod] = useState(2), [complete,setComplete] = useState(false);
  return <><Header agendaHref={"/?data="+day}/><main className="radar-page">
    <div className="court"><RadarIcon size={26}/><h1>Radar da rodada</h1><div className="court-info">Frequência histórica por linha pré-jogo</div></div>
    <div className="market-controls radar-filters">
      <label>Data<input type="date" value={day} onChange={e=>{if(e.target.value) location.href="/?radar=1&data="+e.target.value}}/></label>
      <label>Fundamento<select value={metric} onChange={e=>setMetric(e.target.value as Market)}>{metrics.map(m=><option key={m} value={m}>{m} · {labels[m]}</option>)}</select></label>
      <label>Casa<select value={book} onChange={e=>setBook(e.target.value)}><option>BetMGM</option><option>FanDuel</option></select></label>
      <label>Lado<select value={side} onChange={e=>setSide(e.target.value as Side)}><option value="over">Over · acima</option><option value="under">Under · abaixo</option></select></label>
      <label>Ordenar por frequência<select value={period} onChange={e=>setPeriod(Number(e.target.value))}>{radarPeriods.map((p,i)=><option key={i} value={i}>{p.label}</option>)}</select></label>
      <label className="radar-complete"><input type="checkbox" checked={complete} onChange={e=>setComplete(e.target.checked)}/>Somente amostra completa</label>
    </div>
    <p className="radar-key">Toque na contagem para conferir os jogos, do mais recente ao mais antigo. ✓ Bateu · × Não bateu</p>
    {schedule.error ? <button onClick={schedule.retry}>Recarregar agenda</button> : !schedule.data ? <p>Consultando a agenda…</p> :
      <>{schedule.data.partial && <p>Agenda parcial.</p>}{games.length
        ? <Ranking games={games} metric={metric} book={book} side={side} period={period} complete={complete} day={day}/>
        : <p>Sem jogos agendados para esta data.</p>}</>}
  </main></>;
}
