import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { countUpAt } from "../lib/countUp";
import { sfx, type SfxName } from "../lib/sfx";
import { tr } from "../lib/i18n";

// Animacije sistema (faza 2, stavka 8; oblik iz „Animacije sistema 3”, 16. 12. 2026). Keyframes su u styles.css.
// Okidač je uvek podatak sa API-ja (levelUp, firstClear, promenjen rang, novo očišćeno poglavlje),
// a ovde se samo odlučuje da li se animacija prikazuje. Ništa od ovoga ne blokira klikove.

/**
 * LEVEL UP (Animacije sistema 3, „novo u starom stilu”): svetla linija preseče panel, polovine se razmaknu
 * i otkriju veliki broj novog nivoa koji se puni svetlom odozdo; iza su zraci, a na dnu ostatak XP-a u novom
 * nivou (`percent`). Prikazuje se kad XpResult.levelUp.
 */
export function LevelUp({ level, percent = 0 }: { level: number; percent?: number }) {
  useSfx("level");
  return (
    <section className="levelup" role="status">
      <i className="levelup-rays" aria-hidden="true" />
      <strong className="levelup-title">LEVEL UP</strong>
      <span className="levelup-num" aria-hidden="true">{level}</span>
      <span className="levelup-label">{tr(`Nivo ${level - 1} →`, `Level ${level - 1} →`)} <b className="levelup-new">{level}</b></span>
      <span className="levelup-rest" aria-hidden="true" style={{ "--rest": Math.max(0.02, percent / 100) } as CSSProperties}><i /></span>
      <i className="levelup-half t" aria-hidden="true" />
      <i className="levelup-half b" aria-hidden="true" />
      <i className="levelup-cut" aria-hidden="true" />
    </section>
  );
}

/**
 * „+50 XP” udari iza dugmeta kao veliki obris broja, napuni se zlatom dok se odbrojava od nule, pa nestane;
 * zlatni tragovi odlete naviše. `key` roditelja ponovo pokreće animaciju za svaki novi korak.
 */
export function XpFloat({ xp }: { xp: number }) {
  const shown = useCountUp(xp, 0, 80);
  useSfx("xp");
  return (
    <>
      <span className="fx-sparks" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} style={{ "--i": i, "--sx": `${(i - 3) * 22}px` } as CSSProperties} />
        ))}
      </span>
      <span className="fx-float" aria-hidden="true">+{shown}<small> XP</small></span>
    </>
  );
}

/** Trajanje kapije u ms: pukotina se otvori u sočivo (0,4–0,9 s), pa „uleti” u njega (do 1,55 s) + mala rezerva. */
const GATE_MS = 1700;

/**
 * Ulazak u dungeon: svetla pukotina se otvori u sočivo, linije brzine vuku ka centru, pa pogled „uleti” unutra
 * i stranica se izoštri. Samo dekor (aria-hidden, bez klikova). Uklanja se tajmerom, ne događajem animationend:
 * on ne stiže kad je kartica u pozadini ili su animacije isključene.
 */
export function DungeonGate({ label }: { label: string }) {
  const [open, setOpen] = useState(true);
  useSfx("gate");
  useEffect(() => {
    const t = setTimeout(() => setOpen(false), GATE_MS);
    return () => clearTimeout(t);
  }, []);
  if (!open) return null;
  return (
    <div className="gate" aria-hidden="true">
      <i className="gate-rush" />
      <i className="gate-lens" />
      <i className="gate-seam" />
      <span className="gate-label">{label}</span>
    </div>
  );
}

/**
 * DUNGEON CLEARED: zlatni pečat sa slovom regiona udari u panel uz udarni talas, pa se nagrade „podele” kao karte.
 * Samo kad je BossResultView.firstClear. `mark` je oznaka regiona (slovo u pečatu).
 */
export function RegionCleared({ title, mark, rewards }: { title: string; mark: string; rewards: string[] }) {
  useSfx("cleared");
  const path = useId();
  return (
    <section className="cleared" role="status">
      <span className="sr-only">DUNGEON CLEARED</span>
      <span className="cleared-seal" aria-hidden="true">
        <svg viewBox="0 0 130 130">
          <defs><path id={path} d="M65,65 m-50,0 a50,50 0 1,1 100,0 a50,50 0 1,1 -100,0" /></defs>
          <circle className="cleared-ring" cx="65" cy="65" r="62" />
          <circle className="cleared-ring in" cx="65" cy="65" r="38" />
          <text className="cleared-around"><textPath href={`#${path}`}>DUNGEON CLEARED · DUNGEON CLEARED ·</textPath></text>
          <text className="cleared-mark" x="65" y="84" textAnchor="middle">{mark}</text>
        </svg>
      </span>
      <i className="cleared-shock" aria-hidden="true" />
      <span className="cleared-sub">{tr(`${title} je očišćen. Boss je poražen.`, `${title} is cleared. The boss is defeated.`)}</span>
      <div className="row cleared-deal">
        {rewards.map((r, i) => <span key={r} className="cleared-chip" style={{ "--r": `${(i - (rewards.length - 1) / 2) * 6}deg`, "--i": i } as CSSProperties}>{r}</span>)}
      </div>
    </section>
  );
}

/**
 * Pusti zvuk događaja kad `when` postane tačno (obično pri pojavi animacije), pa opet tek kad bude netačno
 * i ponovo tačno (npr. novi pokušaj testa). Ref čuva da StrictMode u razvoju ne pusti zvuk dvaput.
 */
export function useSfx(name: SfxName, when = true) {
  const played = useRef(false);
  useEffect(() => {
    if (!when) { played.current = false; return; }
    if (played.current) return;
    played.current = true;
    sfx(name);
  }, [name, when]);
}

// ---------- „šta je novo od poslednjeg puta” ----------
// Rang i očišćena poglavlja dolaze sa API-ja; da bi animacija išla samo JEDNOM, pamti se šta je korisnik
// već video. To je udobnost po pregledaču (localStorage), ne stanje igre: ako se izgubi, animacija se preskoči.

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v === null ? null : (JSON.parse(v) as T);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* privatni režim ili blokiran storage: animacija se samo neće ponoviti tačno jednom */
  }
}

/**
 * Prethodni rang ako se rang promenio od poslednjeg prikaza statusa (za razbijanje starog slova), inače null. Prvi prikaz ikad nema animacije.
 * Ref čuva da se upis izvrši jednom i kad StrictMode u razvoju dvaput pokrene efekat.
 */
export function useRankChanged(packId: string, rank: string): string | null {
  const [changed, setChanged] = useState<string | null>(null);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const key = `hunter.rank.${packId}`;
    if (handled.current === key + rank) return;
    handled.current = key + rank;
    const prev = read<string>(key);
    write(key, rank);
    setChanged(prev !== null && prev !== rank ? prev : null);
  }, [packId, rank]);
  return changed;
}

/**
 * Id-jevi koji su se pojavili od poslednjeg prikaza (pamti se pod `key`): novo očišćeno poglavlje,
 * nov predmet u inventaru, nov završen zadatak dana. Prvi prikaz ikad ne vraća ništa (nema animacije).
 */
export function useNewSince(key: string | undefined, ids: string[] | undefined): ReadonlySet<string> {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const handled = useRef<string | null>(null);
  const signature = ids?.join(",");
  useEffect(() => {
    if (!key || !ids) return;
    if (handled.current === key + signature) return;
    handled.current = key + signature;
    const seen = read<string[]>(key);
    write(key, ids);
    if (seen) setFresh(new Set(ids.filter((id) => !seen.includes(id))));
    // ids je opisan potpisom (signature); novi niz iste sadržine ne treba da pokrene efekat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signature]);
  return fresh;
}

/** Poglavlja očišćena od poslednje posete mapi (za kratak sjaj kartice). */
export function useNewlyCleared(packId: string | undefined, doneIds: string[] | undefined): ReadonlySet<string> {
  return useNewSince(packId && `hunter.cleared.${packId}`, doneIds);
}

// ---------- brojke koje se odbrojavaju (Sistem 2.0) ----------

/** Smanjeni pokreti: podešavanje u aplikaciji (data-motion) ILI sistemsko prefers-reduced-motion. */
export function motionReduced() {
  return document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Pauza za animaciju u toku (prijava, buđenje igrača); uz smanjene pokrete se ne čeka. */
export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, motionReduced() ? 0 : ms));
}

/** Ponovo pokreće CSS animaciju klase (npr. tresenje pri svakoj novoj grešci, ne samo prvoj). */
export function replayClass(el: HTMLElement | null, cls: string) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;   // reflow: pregledač „zaboravi” prethodnu animaciju
  el.classList.add(cls);
}

/**
 * Prikazana vrednost koja se odbrojava do `value`. Prvi put kreće od `from` (npr. ono što je korisnik
 * poslednji put video), posle od trenutno prikazane. Uz smanjene pokrete odmah prikazuje `value`.
 * `delayMs` sačeka da se prozor otvori pre brojanja.
 */
export function useCountUp(value: number, from: number = value, delayMs = 300): number {
  const shownRef = useRef(from);
  const [shown, setShown] = useState(from);
  useEffect(() => {
    const start = shownRef.current;
    const show = (v: number) => { shownRef.current = v; setShown(v); };
    if (start === value || motionReduced()) { show(value); return; }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const v = countUpAt(start, value, now - t0 - delayMs);
      show(v);
      if (v !== value) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delayMs]);
  return shown;
}

/**
 * Brojke koje je korisnik poslednji put video na statusu (localStorage, kao rang), da bi se posle
 * završenog koraka XP i poeni odbrojali od stare vrednosti. Čita se jednom pri otvaranju stranice,
 * a upisuje svaki put kad stignu nove vrednosti. Bez zapisa (prvi put) nema odbrojavanja.
 */
export function useSeenNumbers<T extends object>(key: string, current: T): T | null {
  const [seen] = useState(() => read<T>(key));
  const signature = JSON.stringify(current);
  useEffect(() => {
    write(key, current);
    // current je opisan potpisom; novi objekat iste sadržine ne treba ponovo da se upisuje.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signature]);
  return seen;
}

// ---------- plamen niza ----------

/** Snaga plamena po nizu: hladan bez XP-a danas, pa sve jači sa 7 i 30 dana; od 100 dana plav. */
export function flameTier(streak: number, todayXp: number): "off" | "idle" | "t1" | "t7" | "t30" | "t100" {
  if (streak <= 0) return "off";
  if (todayXp <= 0) return "idle";
  return streak >= 100 ? "t100" : streak >= 30 ? "t30" : streak >= 7 ? "t7" : "t1";
}

/** Plamen niza: tri sloja sa različitim ritmom, sjaj i žar čiji broj raste sa nizom. Samo dekor. */
export function Flame({ streak, todayXp }: { streak: number; todayXp: number }) {
  const tier = flameTier(streak, todayXp);
  const embers = tier === "t100" ? 9 : tier === "t30" ? 7 : tier === "t7" ? 5 : tier === "t1" ? 3 : 0;
  return (
    <span className="flame" data-tier={tier} aria-hidden="true">
      <i className="flame-glow" />
      <svg viewBox="0 0 24 24">
        <path className="flame-p1" d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-3-1-5 1-8z" />
        <path className="flame-p2" d="M12 8c.6 2.5 3.6 4 3.6 7.4a3.6 3.6 0 0 1-7.2 0c0-1.8 1.2-3 1.8-4.2 0 1.2.6 1.8 1.2 1.8 0-1.8-.6-3 .6-5z" />
        <path className="flame-p3" d="M12 13c.3 1.3 1.8 2 1.8 3.7a1.8 1.8 0 0 1-3.6 0c0-.9.6-1.5.9-2.1 0 .6.3.9.6.9 0-.9-.3-1.5.3-2.5z" />
      </svg>
      {Array.from({ length: embers }, (_, i) => (
        <i key={i} className="ember" style={{ "--x": `${((i * 9) % 16) - 8}px`, "--ex": `${((i * 13) % 20) - 10}px`, "--t": `${1.1 + (i % 3) * 0.3}s`, "--d": `${(i * 0.37) % 1.6}s` } as CSSProperties} />
      ))}
    </span>
  );
}
