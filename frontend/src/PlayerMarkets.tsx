import { LineMarks } from "./LineMarks";
import { useEffect, useState } from "react";
import { useFeed } from "./useFeed";
import { lineHistory, markets, type Market } from "./lineHistory";
import { labels, type Stats } from "./playerMetrics";
import "./markets.css";

export type Quote = {player: string; metric: Market; book: string; line: number; over: number|null; under: number|null; updated_at: string|null};
type Feed = { quotes: Quote[]; message: string|null };
const frequency = (count: number, valid: number) =>
  `${count} de ${valid} jogos (${Math.round(100 * count / valid)}%)`;
const number = (n: number) => n.toLocaleString("pt-BR", {maximumFractionDigits:3});

type MarketProps = {
  game: string;
  player: string;
  rows: (Stats & {id: string; start: string; opponent: string | null})[];
  size: number;
  setSize: (size: number) => void;
};

export function PlayerMarkets({game, player, rows, size, setSize}: MarketProps) {
  const {data,error,retry} = useFeed<Feed>("/api/partidas/"+game+"/linhas", true);
  const query = new URLSearchParams(location.search);
  const radarMetric = query.get("fundamento") as Market;
  const fromRadar = query.get("via")==="radar" && query.get("jogador")===player && markets.includes(radarMetric);
  const radarLine = Number(query.get("linha"));
  const radarBook = query.get("casa");
  const snapshot = fromRadar && Number.isFinite(radarLine) && radarLine>0 && ["BetMGM","FanDuel"].includes(radarBook??"");
  const [metric,setMetric] = useState<Market>(fromRadar ? radarMetric : "PTS");
  useEffect(()=>{if(fromRadar) document.getElementById("linhas")?.scrollIntoView()},[fromRadar]);
  const [source,setSource] = useState(snapshot ? "Radar" : "Automática");
  const [manual,setManual] = useState("");
  const offers = data?.quotes.filter(q => q.player === player && q.metric === metric) ?? [];
  const books = [...new Set(offers.map(q => q.book))].sort();
  const book = source === "Manual" || (source==="Radar" && snapshot && metric===radarMetric) || books.includes(source) ? source : books[0];
  const manualMode = book === "Manual";
  const custom = /^\d+(?:[.,]\d+)?$/.test(manual.trim()) ? Number(manual.replace(",",".")) : NaN;
  const lines = book==="Radar" ? [radarLine] : manualMode ? (Number.isFinite(custom) && custom > 0 ? [custom] : []) :
    offers.filter(q => q.book === book).map(q => q.line);
  return <section id="linhas" className="player-markets" aria-label="Linhas e odds">
    <h3>Linhas e odds</h3>
    <div className="market-controls">
      <label>Fundamento<select value={metric} onChange={e=>{setMetric(e.target.value as Market);setManual("");}}>
        {markets.map(m=><option key={m} value={m}>{m} · {labels[m]}</option>)}</select></label>
      <label>Fonte<select value={book ?? ""} onChange={e=>setSource(e.target.value)}>
        {snapshot && metric===radarMetric && <option value="Radar">{radarBook} · linha consultada no Radar</option>}
        {!books.length && <option value="">SportsGameOdds</option>}
        {books.map(b=><option key={b}>{b}</option>)}<option value="Manual">Linha manual</option></select></label>
      <label>Histórico<select value={size} onChange={e=>setSize(Number(e.target.value))}>
        <option value={5}>Últimos 5 jogos</option><option value={10}>Últimos 10 jogos</option><option value={0}>Temporada</option></select></label>
      {manualMode && <label>Linha manual<input inputMode="decimal" placeholder="Ex. 19,5" value={manual} onChange={e=>setManual(e.target.value)}/></label>}
    </div>
    {!manualMode && !lines.length && <p>{data?.message ?? (error ? "Erro ao consultar as linhas." : data ? "Sem oferta para este fundamento e atleta." : "Consultando linhas…")} {error && <button onClick={retry}>Tentar novamente</button>}</p>}
    {manualMode && manual && !lines.length && <p>Informe uma linha maior que zero.</p>}
    {lines.map(line=>{
      const q = manualMode ? undefined : offers.find(o=>o.book===book && o.line===line);
      const tally = lineHistory(rows,metric,line);
      return <div className="market-result" key={line}>
        <b>{manualMode ? "Linha manual" : book==="Radar" ? radarBook+" · Radar" : book} · {number(line)} {metric}</b>
        {q && <p>Odds decimais · Over {q.over == null ? "—" : number(q.over)} · Under {q.under == null ? "—" : number(q.under)}<br/>
          SportsGameOdds · {q.updated_at ? new Date(q.updated_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+" de Brasília" : "Horário de atualização indisponível"}</p>}
        {tally.valid ? <div>
          {(["over", "under"] as const).map(side => (
            <div className="radar-side" key={side}>
              <strong>{side === "over" ? "Over (acima)" : "Under (abaixo)"} · {frequency(tally[side], tally.valid)}</strong>
              <LineMarks rows={rows} metric={metric} line={line} side={side} />
            </div>
          ))}
        </div> : <p>Sem atuações válidas para comparar.</p>}
        {rows.length > 0 && <details open={book==="Radar" || undefined}>
          <summary>Conferir jogos usados · {metric}</summary>
          <ul>{rows.map(row => {
            const value = row[metric];
            const outcome = value == null ? "Sem dado" : value > line ? "Over" : value < line ? "Under" : "Igual";
            const day = new Date(row.start).toLocaleDateString("pt-BR", {timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit"});
            return <li key={row.id}>{day} · {row.opponent ?? "—"} · {value ?? "—"} {metric} · {outcome}</li>;
          })}</ul>
        </details>}
      </div>;
    })}
    {!!lines.length && <small>Do jogo mais recente ao mais antigo · ✓ bateu · × não bateu.</small>}
  </section>;
}
