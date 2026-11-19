import { useEffect, useMemo, useRef, useState } from "react";
import type { Game } from "./main";
import type { Quote } from "./PlayerMarkets";
import type { Stats } from "./playerMetrics";
import type { Market } from "./lineHistory";

type Match = { season: number } & Record<"home" | "away", { players: { id: string; name: string }[] }>;
export type Offer = { quote: Quote; game: Game; name: string; team: string; historyUrl: string };
export type Appearance = Stats & { id: string; start: string; opponent: string | null };
type Catalog = { games: Game[]; offers: Offer[]; notices: string[] };

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error("Consulta indisponível");
  return response.json();
}

async function inBatches<T>(items: T[], signal: AbortSignal, run: (item: T) => Promise<void>) {
  let index = 0;
  async function worker() {
    while (!signal.aborted && index < items.length) await run(items[index++]);
  }
  await Promise.all(Array.from({ length: Math.min(items.length, 4) }, worker));
}

export function useRadarLines(games: Game[], metric: Market, book: string) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [attempt, setAttempt] = useState(0);
  const cache = useRef(new Map<string, Appearance[]>());
  const [batch, setBatch] = useState<{ offers: Offer[]; rows: Map<string, Appearance[]>; failed: number }>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const offers: Offer[] = [], notices: string[] = [];
    inBatches(games, signal, async game => {
      const url = "/api/partidas/" + game.id;
      try {
        const [match, feed] = await Promise.all([
          read<Match>(url, signal), read<{ quotes: Quote[]; message: string | null }>(url + "/linhas", signal)
        ]);
        const query = new URLSearchParams({ temporada: String(match.season), antes: game.starts_at });
        for (const side of ["away", "home"] as const) {
          const roster = new Map(match[side].players.map(p => [p.id, p.name]));
          for (const quote of feed.quotes) {
            const name = roster.get(quote.player);
            if (name) offers.push({ game, quote, name, team: game[side].abbreviation,
              historyUrl: "/api/jogadores/" + quote.player + "/historico?" + query });
          }
        }
        if (feed.message) notices.push(game.away.abbreviation + " × " + game.home.abbreviation + " · " + feed.message);
      } catch {
        notices.push(game.away.abbreviation + " × " + game.home.abbreviation + " · consulta indisponível.");
      }
    }).then(() => { if (!signal.aborted) setCatalog({ games, offers, notices }); });
    return () => controller.abort();
  }, [games, attempt]);

  const offers = useMemo(() => catalog?.games === games
    ? catalog.offers.filter(o => o.quote.metric === metric && o.quote.book === book) : undefined,
    [catalog, games, metric, book]);
  useEffect(() => {
    if (!offers) return;
    const controller = new AbortController();
    const { signal } = controller;
    const urls = [...new Set(offers.map(o => o.historyUrl))];
    let failed = 0;
    inBatches(urls.filter(url => !cache.current.has(url)), signal, async url => {
      try {
        const history = await read<{ games: Appearance[] }>(url, signal);
        if (!signal.aborted) cache.current.set(url, history.games.slice(0, 10));
      } catch { failed++; }
    }).then(() => {
      if (!signal.aborted) setBatch({ offers, rows: new Map(cache.current), failed });
    });
    return () => controller.abort();
  }, [offers]);
  return {
    offers, batch: batch && batch.offers === offers ? batch : undefined,
    notices: catalog?.games === games ? catalog.notices : [],
    retry: () => { setBatch(undefined); setCatalog(undefined); setAttempt(n => n + 1); }
  };
}
