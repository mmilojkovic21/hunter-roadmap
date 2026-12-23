import { Link } from "react-router";
import { ApiError } from "../api";
import { describeError } from "../lib/loadError";

/**
 * Dok podaci stižu: obris strane umesto praznog ekrana. `tiles` je za mrežu pločica (mapa, inventar, senke),
 * `rows` za tekst i liste. Pojavi se tek posle kratke pauze (CSS), da brz odgovor ne izazove treptaj.
 */
export function Loading({ shape = "rows" }: { shape?: "rows" | "tiles" }) {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">Sistem učitava podatke…</span>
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
          {query.isFetching ? "Pokušavam…" : "Pokušaj ponovo"}
        </button>
      )}
    </div>
  );
}

export function NoPack() {
  return (
    <div className="sys" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <span className="kicker">[ sistem ] nema aktivnog paketa</span>
      <h1>Izaberi šta učiš</h1>
      <p className="muted" style={{ margin: 0 }}>Učitaj paket sadržaja u Biblioteci ili aktiviraj postojeći.</p>
      <Link className="btn primary" to="/library" style={{ alignSelf: "flex-start" }}>Otvori Biblioteku</Link>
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

export const STATUS_LABEL = { New: "Novo", InProgress: "U toku", Done: "Očišćeno" } as const;
