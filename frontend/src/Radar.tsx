import { useState } from "react";
import { ArrowUpRight, Radar as RadarIcon } from "lucide-react";
import { Header } from "./Header";
import type { Game } from "./main";
import type { Quote } from "./PlayerMarkets";
import { labels, type Stats } from "./playerMetrics";
import { lineHistory, outcome, type Market } from "./lineHistory";
import { useFeed } from "./useFeed";
import "./radar.css";

type Player = {id:string; name:string; status:string};
type Match = {season:number; home:{players:Player[]}; away:{players:Player[]}};
const metrics: Market[] = ["PTS","REB","AST","PRA","3PM"];
function HistoryCell({rows,quote}:{rows:Stats[];quote:Quote}) {
  const h = lineHistory(rows,quote.metric,quote.line);
  if (!h.valid) return <div className="radar-sample">Sem amostra válida</div>;
  return <div className="radar-sample">
    {(["over", "under"] as const).map(side => (
      <div className="radar-side" key={side}>
        <b>{side === "over" ? "Over" : "Under"} {h[side]}/{h.valid}</b>
        <div className="radar-marks" aria-hidden="true">{rows.map((row, index) => {
          const value = row[quote.metric];
          const result = outcome(value, quote.line);
          const hit = result === side;
          const neutral = result === "push" || result === "missing";
          return <i key={index} className={neutral ? "neutral" : hit ? "hit" : "miss"}
            title={`Jogo ${index + 1} · ${value ?? "—"} ${quote.metric} · ${result === "push" ? "Igual à linha" : result === "missing" ? "Sem dado" : hit ? "Bateu" : "Não bateu"}`}>
            {neutral ? "–" : hit ? "✓" : "×"}
          </i>;
        })}</div>
      </div>
    ))}
  </div>;
}
function Offer({quote,game,player,season,team}:{quote:Quote;game:Game;player:Player;season:number;team:string}) {
  const query = new URLSearchParams({temporada:String(season),antes:game.starts_at});
  const history=useFeed<{games:Stats[]}>("/api/jogadores/"+player.id+"/historico?"+query);
  const href = "/?"+new URLSearchParams({partida:game.id,data:game.starts_at.slice(0,10),jogador:player.id,
    fundamento:quote.metric,casa:quote.book,linha:String(quote.line),via:"radar"});
  return <tr><th scope="row"><a href={href+"#linhas"}>{player.name} <ArrowUpRight size={13}/></a><small>{team} · {quote.book}</small></th>
    <td><b>{quote.line.toLocaleString("pt-BR")}</b><small>{quote.metric}</small></td>
    {history.data ? [5,10].map(n=><td key={n}><a href={href+"&janela="+n+"#linhas"} aria-label={"Conferir "+n+" jogos de "+player.name}><HistoryCell rows={history.data!.games.slice(0,n)} quote={quote}/></a></td>) :
      <td colSpan={2}>{history.error ? <button onClick={history.retry}>Recarregar histórico</button> : "Consultando histórico…"}</td>}</tr>;
}
function MatchLines({game,metric,book}:{game:Game;metric:Market;book:string}) {
  const match=useFeed<Match>("/api/partidas/"+game.id);
  const feed=useFeed<{quotes:Quote[];message:string|null}>("/api/partidas/"+game.id+"/linhas");
  const [limit,setLimit]=useState(3);
  const roster=new Map((["away","home"] as const).flatMap(side=>(match.data?.[side].players??[]).map(p=>
    [p.id,{player:p,team:game[side].abbreviation}] as const)));
  const offers=(feed.data?.quotes??[]).filter(q=>q.metric===metric && q.book===book && roster.has(q.player))
    .sort((a,b)=>roster.get(a.player)!.player.name.localeCompare(roster.get(b.player)!.player.name));
  return <section className="radar-game"><div className="radar-game-head"><h2>{game.away.abbreviation} × {game.home.abbreviation}</h2>
    <time>{new Date(game.starts_at).toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"})}</time></div>
    {feed.error || match.error ? <button onClick={()=>{feed.retry();match.retry()}}>Tentar consulta novamente</button> :
     !feed.data || !match.data ? <p>Consultando o confronto…</p> : offers.length===0 ? <p>{feed.data.message??"Sem linha disponível para esta seleção."}</p> :
     <><table><thead><tr><th>Jogador</th><th>Linha</th><th>Últimos 5</th><th>Últimos 10</th></tr></thead><tbody>
      {offers.slice(0,limit).map(q=><Offer key={q.player+"-"+q.line} quote={q} game={game} season={match.data!.season} {...roster.get(q.player)!}/>)}</tbody></table>
      {limit<offers.length && <button className="more-lines" onClick={()=>setLimit(limit+5)}>Mostrar mais linhas ({offers.length-limit})</button>}</>}
  </section>;
}
export function Radar({day}:{day:string}) {
  const schedule=useFeed<{games:Game[];partial:boolean}>("/api/agenda?data="+day);
  const [metric,setMetric]=useState<Market>("PTS"),[book,setBook]=useState("BetMGM");
  const games=schedule.data?.games.filter(g=>g.status==="scheduled")??[];
  return <><Header agendaHref={"/?data="+day}/><main className="radar-page">
    <div className="court"><RadarIcon size={26}/><h1>Radar da rodada</h1><div className="court-info">Frequência histórica acima e abaixo das linhas pré-jogo</div></div>
    <div className="market-controls radar-filters"><label>Data<input type="date" value={day} onChange={e=>{if(e.target.value) location.href="/?radar=1&data="+e.target.value}}/></label>
    <label>Fundamento<select value={metric} onChange={e=>setMetric(e.target.value as Market)}>{metrics.map(m=><option key={m} value={m}>{m} · {labels[m]}</option>)}</select></label>
    <label>Casa<select value={book} onChange={e=>setBook(e.target.value)}><option>BetMGM</option><option>FanDuel</option></select></label></div>
    <p className="radar-key">Do jogo mais recente ao mais antigo · ✓ bateu · × não bateu</p>
    {schedule.error ? <button onClick={schedule.retry}>Recarregar agenda</button> : !schedule.data ? <p>Consultando a agenda…</p> :
    <>{schedule.data.partial && <p>Agenda parcial.</p>}{!games.length && <p>Sem jogos agendados para esta data.</p>}
    {games.map(g=><MatchLines key={g.id} game={g} metric={metric} book={book}/>)}</>}
  </main></>;
}
