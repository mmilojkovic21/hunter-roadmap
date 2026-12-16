import type { CSSProperties, ReactNode } from "react";
import { useSfx } from "./Fx";

/**
 * Poruka sistema: prozor se otvara od tanke linije, pa ulazi tekst (animacija u styles.css, `.notice`;
 * vrednosti iz dizajn kanvasa, „7 · Animacije sistema”).
 * Nije modal i ne blokira klikove; čitači ekrana je čuju preko role="status".
 * Prikazuje se samo kad to kaže odgovor API-ja (npr. XpResult.questCompleted), nikad po pogađanju na klijentu.
 */
export function SystemNotice({ title, children }: { title: string; children?: ReactNode }) {
  useSfx("notice");
  return (
    <section className="notice" role="status">
      {/* Uglovi „zaključaju” prozor kad se otvori, skener prođe kroz njega, naslov se kuca (--n = broj znakova). */}
      <i className="notice-corner c1" aria-hidden="true" />
      <i className="notice-corner c2" aria-hidden="true" />
      <i className="notice-corner c3" aria-hidden="true" />
      <i className="notice-corner c4" aria-hidden="true" />
      <i className="notice-scan" aria-hidden="true" />
      <span className="notice-title" style={{ "--n": title.length } as CSSProperties}>{title}</span>
      {children && <span className="notice-text">{children}</span>}
    </section>
  );
}

/** Poruka za završen dnevni zadatak; ista na stranici poglavlja i testa. */
export function QuestCompletedNotice() {
  return (
    <SystemNotice title="[ ! ] DNEVNI ZADATAK ZAVRŠEN">
      Nagrada je osvojena: slobodan poen. Sutra stiže novi zadatak.
    </SystemNotice>
  );
}
