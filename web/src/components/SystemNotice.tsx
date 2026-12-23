import type { CSSProperties, ReactNode } from "react";
import { useSfx } from "./Fx";
import { tr } from "../lib/i18n";

/**
 * Poruka sistema: svetla linija preseče mesto, sve stane na trenutak, pa se iz nje rasklopi prozor i ulazi tekst
 * (styles.css, `.notice`; „Animacije sistema 3”, novo u starom stilu).
 * Nije modal i ne blokira klikove; čitači ekrana je čuju preko role="status".
 * Prikazuje se samo kad to kaže odgovor API-ja (npr. XpResult.questCompleted), nikad po pogađanju na klijentu.
 */
export function SystemNotice({ title, children }: { title: string; children?: ReactNode }) {
  useSfx("notice");
  return (
    <section className="notice" role="status">
      {/* Svetla linija se raširi u prozor, svetlo jednom obiđe ivicu, pa se naslov kuca (--n = broj znakova). */}
      <i className="notice-trace" aria-hidden="true" />
      <span className="notice-title" style={{ "--n": title.length } as CSSProperties}>{title}</span>
      {children && <span className="notice-text">{children}</span>}
    </section>
  );
}

/** Poruka za završen dnevni zadatak; ista na stranici poglavlja i testa. */
export function QuestCompletedNotice() {
  return (
    <SystemNotice title={tr("[ ! ] DNEVNI ZADATAK ZAVRŠEN", "[ ! ] DAILY QUEST COMPLETED")}>
      {tr("Nagrada je osvojena: slobodan poen. Sutra stiže novi zadatak.", "Reward earned: a free point. A new quest arrives tomorrow.")}
    </SystemNotice>
  );
}
