import type { DailyQuestView } from "../api";
import { plural, tr } from "./i18n";

// Pravila glavnog menija (dok, donja traka, sistemski prozor): koje strane postoje, šta piše na značkama,
// kuda vodi prevlačenje na telefonu. Čiste funkcije, pa se testiraju bez React-a (menu.test.ts).

export type MenuIcon = "status" | "map" | "arena" | "sim" | "inv" | "shadow" | "lib" | "set";

export interface MenuItem { to: string; label: string; short: string; icon: MenuIcon; group: string }

/** Redosled je i redosled za prelaze (desno = napred). Grupe razdvaja tanka crta u doku. */
export const MENU: readonly MenuItem[] = [
  { to: "/", label: "Status", short: "Status", icon: "status", group: "napredak" },
  { to: "/map", label: tr("Mapa veština", "Skill map"), short: tr("Mapa", "Map"), icon: "map", group: "napredak" },
  { to: "/arena", label: tr("Intervju arena", "Interview arena"), short: "Arena", icon: "arena", group: "trening" },
  { to: "/simulation", label: tr("Simulacija", "Simulation"), short: tr("Simulacija", "Simulation"), icon: "sim", group: "trening" },
  { to: "/inventory", label: tr("Inventar", "Inventory"), short: tr("Inventar", "Inventory"), icon: "inv", group: "nagrade" },
  { to: "/shadows", label: tr("Vojska senki", "Shadow army"), short: tr("Senke", "Shadows"), icon: "shadow", group: "nagrade" },
  { to: "/library", label: tr("Biblioteka", "Library"), short: tr("Biblioteka", "Library"), icon: "lib", group: "sistem" },
  { to: "/settings", label: tr("Podešavanja", "Settings"), short: tr("Podešavanja", "Settings"), icon: "set", group: "sistem" },
];

/** Donja traka na telefonu: četiri najčešće strane; ostale su u listi „Više”. */
export const PHONE_TABS: readonly string[] = ["/", "/map", "/arena", "/simulation"];

/** Indeks strane u meniju; poglavlje, test i boss pripadaju mapi. -1 za nepoznatu putanju. */
export function menuIndex(pathname: string): number {
  if (pathname === "/") return 0;
  if (/^\/(chapters|boss)\//.test(pathname)) return 1;
  return MENU.findIndex((m) => m.to !== "/" && (pathname === m.to || pathname.startsWith(m.to + "/")));
}

/** Naslov u ostrvu na telefonu (tamo nema doka sa natpisima, pa ostrvo kaže gde si). */
export function pageTitle(pathname: string): string {
  if (/^\/chapters\/[^/]+\/test$/.test(pathname)) return "Dungeon test";
  if (pathname.startsWith("/chapters/")) return tr("Poglavlje", "Chapter");
  if (pathname.startsWith("/boss/")) return "Boss gate";
  return MENU[menuIndex(pathname)]?.label ?? "Hunter Roadmap";
}

/** Smer prelaza između dve strane (stranica klizi u smeru kretanja kroz meni); null kad nema smisla. */
export function navDirection(from: string, to: string): "next" | "prev" | null {
  const a = menuIndex(from), b = menuIndex(to);
  if (a < 0 || b < 0 || a === b) return null;
  return b > a ? "next" : "prev";
}

/** Najmanji pomak prsta (px) da se prevlačenje računa kao promena strane, ne kao nehotičan dodir. */
export const SWIPE_MIN = 60;

/**
 * Prevlačenje po sadržaju na telefonu: levo = sledeća strana donje trake, desno = prethodna.
 * Mora biti pretežno vodoravno (inače je to skrolovanje) i samo sa strana iz donje trake.
 */
export function swipeTarget(pathname: string, dx: number, dy: number): string | null {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) <= Math.abs(dy) * 1.5) return null;
  const i = PHONE_TABS.indexOf(pathname);
  if (i < 0) return null;
  return PHONE_TABS[i + (dx < 0 ? 1 : -1)] ?? null;
}

/**
 * Kazna je aktivna dok neko ponavljanje iz današnjeg zadatka nije završeno (isto pravilo kao prozor kazne na statusu).
 * Meni je samo prikazuje (crvena vinjeta, značka); strane se ne zaključavaju.
 */
export function isPenaltyActive(quest: DailyQuestView | null | undefined): boolean {
  return quest?.tasks.some((t) => t.review && !t.done) ?? false;
}

/** Osvojeni predmeti koje korisnik još nije video u inventaru. Bez zapisa (inventar nikad otvoren) nema značke. */
export function newItemCount(owned: readonly string[], seen: readonly string[] | null): number {
  if (!seen) return 0;
  return owned.filter((k) => !seen.includes(k)).length;
}

export interface MenuCounts {
  quest: { done: number; total: number } | null;
  penalty: boolean;
  arenaQueue: number;
  shadowsReady: number;
  newItems: number;
}

export type BadgeTone = "ghost" | "accent" | "ok" | "gold" | "red";
/** `text` je ono što se vidi na znački, `label` ide u ime linka za čitač ekrana. */
export interface MenuBadge { text: string; tone: BadgeTone; label: string }

/** Značka stavke menija: šta na toj strani čeka. null kad nema ničega. */
export function menuBadge(to: string, c: MenuCounts): MenuBadge | null {
  switch (to) {
    case "/":
      if (c.penalty) return { text: "!", tone: "red", label: tr("aktivan kazneni zadatak", "penalty quest active") };
      if (c.quest && c.quest.total > 0) return { text: `${c.quest.done}/${c.quest.total}`, tone: "ghost", label: tr(`dnevni zadatak ${c.quest.done} od ${c.quest.total}`, `daily quest ${c.quest.done} of ${c.quest.total}`) };
      return null;
    case "/arena":
      return c.arenaQueue > 0 ? { text: String(c.arenaQueue), tone: "accent", label: tr(`${c.arenaQueue} ${cardWord(c.arenaQueue)} na redu`, `${plural(c.arenaQueue, "card")} due`) } : null;
    case "/shadows":
      return c.shadowsReady > 0 ? { text: String(c.shadowsReady), tone: "ok", label: tr(`${c.shadowsReady} ${c.shadowsReady === 1 ? "senka spremna" : "senke spremne"} za izvlačenje`, `${plural(c.shadowsReady, "shadow")} ready to extract`) } : null;
    case "/inventory":
      return c.newItems > 0 ? { text: "•", tone: "gold", label: c.newItems === 1 ? tr("nov predmet", "new item") : tr(`${c.newItems} nova predmeta`, `${c.newItems} new items`) } : null;
    default:
      return null;
  }
}

/** Ime stavke sa značkom za čitač ekrana: „Intervju arena, 14 kartica na redu”. */
export function menuLabel(item: MenuItem, badge: MenuBadge | null): string {
  return badge ? `${item.label}, ${badge.label}` : item.label;
}

// Srpska množina: 1 kartica, 2–4 kartice, 5+ kartica (11–14 su uvek „kartica”).
function cardWord(n: number): string {
  const d = n % 10, dd = n % 100;
  if (d === 1 && dd !== 11) return "kartica";
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return "kartice";
  return "kartica";
}
