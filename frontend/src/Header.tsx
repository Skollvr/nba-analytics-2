import { useState } from "react";
import { CalendarDays, Globe2, Moon, Sun } from "lucide-react";

export function Header({ agendaHref }: { agendaHref: string }) {
  const radarActive = new URLSearchParams(location.search).has("radar");
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  function toggleTheme() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem("nba-theme", theme);
    } catch {
      /* Private browsing. */
    }
  }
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
        <a href={agendaHref} className="active-nav" aria-current={radarActive ? undefined : "page"}>
          <CalendarDays size={15} />
          Agenda
        </a>
        <a className="active-nav" aria-current={radarActive ? "page" : undefined} href={"/?radar=1&data=" + (new URLSearchParams(location.search).get("data") || new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date()))}>Radar</a>
        <span className="zone">
          <Globe2 size={15} /> Horário de Brasília
        </span>
        <button
          className="icon-btn theme-toggle"
          aria-label={dark ? "Ativar tema claro" : "Ativar tema escuro"}
          title={dark ? "Ativar tema claro" : "Ativar tema escuro"}
          onClick={toggleTheme}
        >
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  );
}
