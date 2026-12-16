import { useSyncExternalStore } from "react";
import { getToasts, subscribeToasts, type ToastTone } from "../lib/toasts";

/**
 * Poruke sistema u donjem desnom uglu (lib/toasts.ts). Region je aria-live, a ne role="status":
 * poruka je dodatak onome što stranica već prikazuje, pa ne sme da se meša sa statusom stranice.
 * Ne prima klikove (pointer-events: none), pa nikad ne prekriva dugme ispod sebe.
 */
/** Znak u obojenom polju levo od poruke; boja nosi značenje (obično, nagrada, loše). */
const ICON: Record<ToastTone, string> = { info: "!", gold: "★", bad: "×" };

export function Toasts() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts);
  return (
    <div className="toasts" aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}${t.leaving ? " out" : ""}`}>
          <b className="toast-ic" aria-hidden="true">{ICON[t.tone]}</b>
          <span className="toast-text">{t.text}</span>
        </div>
      ))}
    </div>
  );
}
