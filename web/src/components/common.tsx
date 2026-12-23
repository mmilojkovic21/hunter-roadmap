import { Link } from "react-router";
import { ApiError } from "../api";
import { describeError } from "../lib/loadError";
import { tr } from "../lib/i18n";

/**
 * Dok podaci stižu: obris strane umesto praznog ekrana. `tiles` je za mrežu pločica (mapa, inventar, senke),
 * `rows` za tekst i liste. Pojavi se tek posle kratke pauze (CSS), da brz odgovor ne izazove treptaj.
 */
export function Loading({ shape = "rows" }: { shape?: "rows" | "tiles" }) {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">{tr("Sistem učitava podatke…", "The system is loading data…")}</span>
      <div className="sk-win" aria-hidden="true">
        <i className="sk-head" />
        {shape === "tiles"
          ? <div className="sk-tiles">{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</div>
          : <div className="sk-rows">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>}
      </div>
    </div>
  );
}

/** Upit čija je greška prikazana; samo ono što treba za „Pokušaj ponovo” (TanStack Query rezultat ga zadovoljava). */
interface Retryable { refetch: () => unknown; isFetching: boolean }

/** `query` se daje kad greška stoji umesto cele strane ili dela: tada je tu i dugme za ponovni pokušaj. */
export function ErrorBox({ error, query }: { error: unknown; query?: Retryable }) {
  if (error instanceof ApiError && error.status === 404) return <NoPack />;
  const e = describeError(error);
  return (
    <div className="error" role="alert">
      <strong className="error-title">{e.title}</strong>
      <span>{e.text}</span>
      {query && e.retry && (
        <button type="button" className="btn error-retry" disabled={query.isFetching} onClick={() => void query.refetch()}>
          {query.isFetching ? tr("Pokušavam…", "Trying…") : tr("Pokušaj ponovo", "Try again")}
        </button>
      )}
    </div>
  );
}

export function NoPack() {
  return (
    <div className="sys" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <span className="kicker">{tr("[ sistem ] nema aktivnog paketa", "[ system ] no active pack")}</span>
      <h1>{tr("Izaberi šta učiš", "Choose what to learn")}</h1>
      <p className="muted" style={{ margin: 0 }}>{tr("Učitaj paket sadržaja u Biblioteci ili aktiviraj postojeći.", "Load a content pack in the Library or activate an existing one.")}</p>
      <Link className="btn primary" to="/library" style={{ alignSelf: "flex-start" }}>{tr("Otvori Biblioteku", "Open the Library")}</Link>
    </div>
  );
}

export function Bar({ pct, color }: { pct: number; color?: string }) {
  return (
    <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
    </div>
  );
}

export const STATUS_LABEL = { New: tr("Novo", "New"), InProgress: tr("U toku", "In progress"), Done: tr("Očišćeno", "Cleared") } as const;
