import { useSyncExternalStore } from "react";
import { getToasts, subscribeToasts } from "../lib/toasts";

/**
 * Poruke sistema u donjem desnom uglu (lib/toasts.ts). Region je aria-live, a ne role="status":
 * poruka je dodatak onome što stranica već prikazuje, pa ne sme da se meša sa statusom stranice.
 * Ne prima klikove (pointer-events: none), pa nikad ne prekriva dugme ispod sebe.
 */
export function Toasts() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts);
  return (
    <div className="toasts" aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}${t.leaving ? " out" : ""}`}>{t.text}</div>
      ))}
    </div>
  );
}
