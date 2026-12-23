import { Fragment, useEffect, useLayoutEffect, useRef, type CSSProperties, type Dispatch, type PointerEvent, type ReactNode, type SetStateAction } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type StatusView } from "../api";
import { Flame, motionReduced } from "./Fx";
import { sfx } from "../lib/sfx";
import { inFocusMode } from "./focusMode";
import { Icon } from "./Icon";
import { Window } from "./Window";
import { Logo } from "./Logo";
import { LangSwitch } from "./LangSwitch";
import {
  MENU, PHONE_TABS, isPenaltyActive, menuBadge, menuIndex, menuLabel, navDirection, newItemCount, pageTitle, swipeTarget,
  type MenuBadge, type MenuCounts, type MenuItem,
} from "../lib/menu";
import { tr } from "../lib/i18n";

/*
 * Glavni meni (artifact „Predlozi menija”, kartica „Finalno”). Bez bočnog menija, pa sadržaj ima celu širinu.
 * Web: gornja traka (Nastavi, [ SISTEM ], rang i niz), stakleni dok sa 8 strana na dnu i sistemski prozor (taster S).
 * Telefon (≤ 700 px, samo CSS): ostrvo na vrhu otvara isti sistemski prozor, donja traka sa 4 strane + „Više”,
 * prevlačenje po sadržaju menja strane iz donje trake. Prelazi između strana idu preko View Transitions API-ja
 * (React Router `viewTransition`); pregledač bez njega samo zameni stranu.
 * Brojevi dolaze iz upita koje stranice već koriste (status, arena, senke, inventar), bez novog endpoint-a.
 */

export interface MenuData { status: StatusView | undefined; counts: MenuCounts }

export function useMenuData(): MenuData {
  const status = useQuery({ queryKey: ["status"], queryFn: api.status });
  // Isti ključevi kao na stranicama, pa meni i stranica dele keš i jedan zahtev.
  const arena = useQuery({ queryKey: ["arena", null], queryFn: () => api.arena(null) });
  const shadows = useQuery({ queryKey: ["shadows"], queryFn: api.shadows });
  const inventory = useQuery({ queryKey: ["inventory"], queryFn: api.inventory });
  const quest = status.data?.dailyQuest ?? null;
  const owned = inventory.data?.items.filter((i) => i.owned).map((i) => i.key) ?? [];
  return {
    status: status.data,
    counts: {
      quest: quest ? { done: quest.doneCount, total: quest.tasks.length } : null,
      penalty: isPenaltyActive(quest),
      arenaQueue: arena.data?.queue.length ?? 0,
      shadowsReady: shadows.data?.candidates.filter((c) => c.ready).length ?? 0,
      // Samo čitanje: zapis „viđeno” pravi stranica Inventar (useNewSince), da njena animacije novog predmeta ostane.
      newItems: newItemCount(owned, readSeenItems()),
    },
  };
}

function readSeenItems(): string[] | null {
  try {
    const raw = localStorage.getItem("hunter.items");
    return raw ? (JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

// ---------- prelazi između strana ----------

/**
 * Smer prelaza za CSS (html[data-dir]): stara strana odlazi levo kad se ide napred kroz meni, desno kad se ide nazad.
 * Briše se posle animacije, da ga obični linkovi na stranicama ne nasleđuju.
 */
function prepareTransition(from: string, to: string) {
  const root = document.documentElement;
  const dir = navDirection(from, to);
  if (dir) root.dataset.dir = dir;
  else delete root.dataset.dir;
  window.setTimeout(() => { delete root.dataset.dir; }, 700);
}

const transitions = () => !motionReduced();

// ---------- delovi ----------

function Pip({ badge }: { badge: MenuBadge | null }) {
  return badge ? <span className={`pip pip-${badge.tone}`} aria-hidden="true">{badge.text}</span> : null;
}

function RankGem({ rank, small = false }: { rank: string; small?: boolean }) {
  return <span className={small ? "gem gem-sm" : "gem"} data-rank={rank} aria-hidden="true"><span>{rank}</span></span>;
}

/** Stavka menija sa aktivnim stanjem: tačna strana je „page”, poglavlje i test su „location” unutar mape. */
function MenuLink({ item, index, counts, className, style, onSelect, children }: {
  item: MenuItem; index: number; counts: MenuCounts; className?: string; style?: CSSProperties;
  /** Poziva se pre prelaza (npr. pločica koja se raširi u stranu). */
  onSelect?: (el: HTMLAnchorElement) => void;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const active = menuIndex(pathname) === index;
  return (
    <Link to={item.to} viewTransition={transitions()} style={style}
      onClick={(e) => { prepareTransition(pathname, item.to); onSelect?.(e.currentTarget); }}
      className={[className, active && "active"].filter(Boolean).join(" ") || undefined}
      aria-current={active ? (pathname === item.to ? "page" : "location") : undefined}
      aria-label={menuLabel(item, menuBadge(item.to, counts))}>
      {children}
    </Link>
  );
}

/** Dugme koje otvara sistemski prozor (S). */
function SystemButton({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="tb-pill tb-sys" onClick={onOpen} aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="S">
      <Icon name="status" size={16} />
      <span>{tr("[ SISTEM ]", "[ SYSTEM ]")}</span>
      <kbd aria-hidden="true">S</kbd>
      <span className="sr-only">{tr(", sistemski prozor", ", system window")}</span>
    </button>
  );
}

/**
 * Gornja traka na webu. Uz aktivnu kaznu „Nastavi” postaje crvena oznaka koja vodi na status (strane se ne zaključavaju).
 * Na Statusu nema „Nastavi”: tamo je „Sledeći korak” već glavna stvar na strani.
 */
export function TopBar({ data, sysOpen, onSystem }: { data: MenuData; sysOpen: boolean; onSystem: () => void }) {
  const s = data.status;
  const { pathname } = useLocation();
  const continueTo = s?.current ? `/chapters/${encodeURIComponent(s.current.id)}` : "/map";
  return (
    <header className="topbar">
      <Link to="/" className="brand-mini" aria-label={tr("Hunter Roadmap, status", tr("Hunter Roadmap, status", "Hunter Roadmap, status"))}>
        <Logo size={34} small />
        <span className="brand-name" aria-hidden="true">Hunter Roadmap</span>
      </Link>
      {s && (data.counts.penalty
        ? <Link to="/" className="tb-pill tb-red">{tr("[ ! ] Kazneni zadatak", "[ ! ] Penalty quest")}</Link>
        : pathname !== "/" && <Link to={continueTo} className="tb-pill"><Icon name="play" size={14} /><span className="tb-pill-text">{tr("Nastavi", "Continue")}: {s.current?.title ?? tr("Mapa veština", "Skill map")}</span></Link>)}
      <SystemButton open={sysOpen} onOpen={onSystem} />
      <span className="topbar-sp" />
      <LangSwitch />
      {s && (
        <>
          <span className="chip"><RankGem rank={s.rank} small /><span aria-hidden="true">{s.rank} · {s.level.level}</span><span className="sr-only">{tr(`Rang ${s.rank}, nivo ${s.level.level}`, `Rank ${s.rank}, level ${s.level.level}`)}</span></span>
          <span className="chip chip-flame"><Flame streak={s.streak} todayXp={s.todayXp} /><span aria-hidden="true">{s.streak}</span><span className="sr-only">{tr(`Niz ${s.streak} dana`, `${s.streak}-day streak`)}</span></span>
        </>
      )}
    </header>
  );
}

/** Stakleni dok na dnu (web): ikonice se uvećavaju na hover, natpis iskače iznad, tanka crta deli grupe. */
export function Dock({ counts }: { counts: MenuCounts }) {
  return (
    <nav className="dock" aria-label={tr("Glavni meni", "Main menu")}>
      {MENU.map((m, i) => (
        <Fragment key={m.to}>
          {i > 0 && MENU[i - 1].group !== m.group && <span className="dock-sep" aria-hidden="true" />}
          <MenuLink item={m} index={i} counts={counts}>
            <Icon name={m.icon} size={23} />
            <Pip badge={menuBadge(m.to, counts)} />
            <span className="dock-tip" aria-hidden="true">{m.label}</span>
          </MenuLink>
        </Fragment>
      ))}
    </nav>
  );
}

/** Ostrvo na vrhu (telefon): strana, dnevni zadatak (prsten), niz. Dodir ili povlačenje nadole otvara sistemski prozor. */
export function Island({ data, sysOpen, onSystem }: { data: MenuData; sysOpen: boolean; onSystem: () => void }) {
  const { pathname } = useLocation();
  const s = data.status;
  const { quest, penalty } = data.counts;
  const startY = useRef<number | null>(null);
  const opened = useRef(false);
  const title = penalty ? tr("Kazneni zadatak", "Penalty quest") : pageTitle(pathname);
  const label = [tr(`Sistemski prozor: ${title}`, `System window: ${title}`), quest && tr(`zadatak ${quest.done} od ${quest.total}`, `quest ${quest.done} of ${quest.total}`), s && tr(`niz ${s.streak} dana`, `${s.streak}-day streak`)].filter(Boolean).join(", ");

  return (
    <div className="island-wrap">
      <button type="button" className={penalty ? "island pen" : "island"} aria-haspopup="dialog" aria-expanded={sysOpen} aria-label={label}
        onPointerDown={(e) => { startY.current = e.clientY; }}
        onPointerUp={(e) => {
          // Povlačenje nadole otvara prozor kao list koji se spušta; klik koji sledi se onda ne računa kao drugi dodir.
          if (startY.current !== null && e.clientY - startY.current > 25 && !sysOpen) { opened.current = true; onSystem(); }
          startY.current = null;
        }}
        onClick={() => { if (opened.current) { opened.current = false; return; } onSystem(); }}>
        {s && <RankGem rank={s.rank} small />}
        <span className="island-title">{title}</span>
        <span className="island-meta" aria-hidden="true">
          {quest && quest.total > 0 && <><span className="qring" style={{ "--p": (quest.done / quest.total) * 100 } as CSSProperties} />{quest.done}/{quest.total}</>}
          {s && <><Flame streak={s.streak} todayXp={s.todayXp} />{s.streak}</>}
        </span>
      </button>
    </div>
  );
}

/** Donja traka (telefon): 4 najčešće strane + „Više” sa ostalima. */
export function TabBar({ counts, moreOpen, onMore }: { counts: MenuCounts; moreOpen: boolean; onMore: () => void }) {
  const { pathname } = useLocation();
  const moreActive = !PHONE_TABS.includes(MENU[menuIndex(pathname)]?.to ?? "");
  const restBadge = MENU.filter((m) => !PHONE_TABS.includes(m.to)).some((m) => menuBadge(m.to, counts));
  return (
    <nav className="tabbar" aria-label={tr("Glavni meni", "Main menu")}>
      {MENU.map((m, i) => PHONE_TABS.includes(m.to) && (
        <MenuLink key={m.to} item={m} index={i} counts={counts}>
          <Icon name={m.icon} size={22} />
          <span aria-hidden="true">{m.short}</span>
          {menuBadge(m.to, counts)?.tone !== "ghost" && <Pip badge={menuBadge(m.to, counts)} />}
        </MenuLink>
      ))}
      <button type="button" className={moreActive ? "active" : undefined} onClick={onMore} aria-haspopup="dialog" aria-expanded={moreOpen}
        aria-label={restBadge ? tr("Više, nešto novo čeka", "More, something new is waiting") : tr("Više", "More")}>
        <Icon name="more" size={22} />
        <span aria-hidden="true">{tr("Više", "More")}</span>
        {restBadge && <span className="pip pip-gold" aria-hidden="true">•</span>}
      </button>
    </nav>
  );
}

// ---------- prozori (pravi <dialog>: fokus ostaje unutra, Esc zatvara) ----------

/**
 * Otvara i zatvara <dialog> prema stanju. Pri promeni strane se zatvara odmah u fazi commit-a (layout effect),
 * da prelaz stranice (View Transition) uhvati novu stranu bez prozora.
 */
function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); sfx("menuOpen"); }
    if (!open && d.open) { d.close(); sfx("menuClose"); }
  }, [open]);
  useLayoutEffect(() => {
    if (ref.current?.open) ref.current.close();
    delete document.documentElement.dataset.vt;
  }, [pathname]);
  return ref;
}

function Account({ email, onLogout }: { email: string; onLogout: () => void }) {
  return (
    <div className="account">
      <span className="account-avatar" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
      <span className="account-email" title={email}>{email}</span>
      <LangSwitch />
      <button type="button" className="btn account-out" onClick={onLogout}><Icon name="out" size={16} />{tr("Odjava", "Sign out")}</button>
    </div>
  );
}

/**
 * Sistemski prozor: bento pločice sa onim što na svakoj strani čeka, pa nalog i odjava.
 * Pločica se pri prelazu raširi u stranu: dobija ime prelaza „pg” umesto sadržaja (html[data-vt="tile"]).
 */
export function SystemWindow({ open, onClose, data, email, onLogout }: { open: boolean; onClose: () => void; data: MenuData; email: string; onLogout: () => void }) {
  const ref = useDialog(open);
  const s = data.status;
  const c = data.counts;

  function expand(el: HTMLElement) {
    // Ista strana: nema promene putanje (ni zatvaranja u useDialog), pa se prozor samo zatvara.
    if (el.getAttribute("aria-current") === "page") { onClose(); return; }
    if (!transitions()) return;
    const root = document.documentElement;
    delete root.dataset.dir;   // pločica se širi u mestu, bez klizanja levo-desno
    root.dataset.vt = "tile";
    el.style.viewTransitionName = "pg";
    window.setTimeout(() => { el.style.viewTransitionName = ""; delete root.dataset.vt; }, 700);
  }

  const tile = (i: number, cls: string, body: ReactNode) => (
    <MenuLink item={MENU[i]} index={i} counts={c} className={`bt ${cls}`} style={{ "--i": i } as CSSProperties} onSelect={expand}>
      <span className="bt-h"><Icon name={MENU[i].icon} size={17} />{MENU[i].label}</span>
      {body}
    </MenuLink>
  );

  const xpSegs = s ? Math.round(s.level.percent / 10) : 0;
  return (
    <dialog ref={ref} className="sysw" aria-label={tr("Sistemski prozor", "System window")} onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {/* Sadržaj postoji samo dok je prozor otvoren: zatvoren prozor ne duplira tekst stranice (čitači, testovi). */}
      {open && <Window title={tr("Sistem", "System")} glass>
        <button type="button" className="sysw-close" onClick={onClose} aria-label={tr("Zatvori (Esc)", "Close (Esc)")}><Icon name="close" size={16} /></button>
        <nav className="bento" aria-label={tr("Sve strane", "All pages")}>
          {tile(0, "bt-big", c.penalty || !s
            ? <><span className="bt-big-num red">{s ? tr("KAZNA", "PENALTY") : "—"}</span><span className="bt-sub">{s ? tr("Kazneni zadatak čeka: prvo ponavljanje slabih tačaka.", "A penalty quest is waiting: review your weak points first.") : tr("Nema aktivnog paketa.", "There is no active pack.")}</span></>
            : <>
                <span className="bt-row"><RankGem rank={s.rank} /><span><span className="bt-big-num">{tr(`NIVO ${s.level.level}`, `LEVEL ${s.level.level}`)}</span><br /><span className="bt-sub">{tr(`${s.level.xpIntoLevel} / ${s.level.xpForNextLevel} XP · danas +${s.todayXp}`, `${s.level.xpIntoLevel} / ${s.level.xpForNextLevel} XP · +${s.todayXp} today`)}</span></span></span>
                <span className="bt-xp" aria-hidden="true">{Array.from({ length: 10 }, (_, k) => <i key={k} className={k < xpSegs ? "on" : undefined} />)}</span>
                <span className="bt-sub">{c.quest ? tr(`Dnevni zadatak ${c.quest.done}/${c.quest.total} · `, `Daily quest ${c.quest.done}/${c.quest.total} · `) : ""}{tr(`niz ${s.streak} ${s.streak === 1 ? "dan" : "dana"}`, `${s.streak}-day streak`)}</span>
              </>)}
          {tile(1, "bt-wide", <><span className="bt-sub">{tr("Sledeće poglavlje", "Next chapter")}</span><span className="bt-num bt-title">{s?.current?.title ?? tr("Sve očišćeno", "All cleared")}</span></>)}
          {tile(2, "", <><span className="bt-num">{c.arenaQueue}</span><span className="bt-sub">{tr("na redu danas", "due today")}</span></>)}
          {tile(3, "", <><span className="bt-num bt-title">45 min</span><span className="bt-sub">{tr("intervju uz tajmer", "timed interview")}</span></>)}
          {tile(4, "", c.newItems > 0
            ? <><span className="bt-num gold">{tr("NOVO", "NEW")}</span><span className="bt-sub">{c.newItems === 1 ? tr("nov predmet", "new item") : tr(`${c.newItems} nova predmeta`, `${c.newItems} new items`)}</span></>
            : <span className="bt-sub">{tr("Titule, bedževi, predmeti", "Titles, badges, items")}</span>)}
          {tile(5, "", <><span className={c.shadowsReady > 0 ? "bt-num ok" : "bt-num"}>{c.shadowsReady}</span><span className="bt-sub">{tr("spremno za izvlačenje", "ready to extract")}</span></>)}
          {tile(6, "", <span className="bt-sub">{s ? s.pack.title : tr("Paketi i upload", "Packs and upload")}</span>)}
          {tile(7, "", <span className="bt-sub">{tr("Tema, sjaj, dnevni cilj", "Theme, language, daily goal")}</span>)}
        </nav>
        <Account email={email} onLogout={onLogout} />
      </Window>}
    </dialog>
  );
}

/** List „Više” (telefon): strane koje nisu u donjoj traci, nalog i odjava. */
export function MoreSheet({ open, onClose, counts, email, onLogout }: { open: boolean; onClose: () => void; counts: MenuCounts; email: string; onLogout: () => void }) {
  const ref = useDialog(open);
  return (
    <dialog ref={ref} className="sheet" aria-label={tr("Više", "More")} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open && <div className="sheet-in">
        <nav className="sheet-nav" aria-label={tr("Ostale strane", "Other pages")}>
          {MENU.map((m, i) => !PHONE_TABS.includes(m.to) && (
            <MenuLink key={m.to} item={m} index={i} counts={counts} onSelect={() => onClose()}>
              <Icon name={m.icon} size={20} />
              <span className="sheet-label" aria-hidden="true">{m.label}</span>
              <Pip badge={menuBadge(m.to, counts)} />
            </MenuLink>
          ))}
        </nav>
        <Account email={email} onLogout={onLogout} />
      </div>}
    </dialog>
  );
}

// ---------- prevlačenje i prečica ----------

/** Prevlačenje prstom po sadržaju (telefon) menja strane iz donje trake, uz kratku vibraciju gde je podržana. */
export function useSwipeNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      const phone = window.matchMedia("(max-width: 700px)").matches;
      start.current = e.pointerType === "touch" && phone && !inFocusMode() && !inScroller(e.target as HTMLElement, e.currentTarget) ? { x: e.clientX, y: e.clientY } : null;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const to = swipeTarget(pathname, e.clientX - s.x, e.clientY - s.y);
      if (!to) return;
      try { navigator.vibrate?.(10); } catch { /* iOS i desktop nemaju vibraciju */ }
      prepareTransition(pathname, to);
      void navigate(to, { viewTransition: transitions() });
    },
    onPointerCancel() { start.current = null; },
  };
}

// Pokret u polju za unos, kodu ili delu koji se sam skroluje vodoravno pripada tom elementu, ne meniju.
function inScroller(el: HTMLElement | null, root: HTMLElement): boolean {
  if (el?.closest("input, textarea, select, pre, [data-no-swipe]")) return true;
  for (let n = el; n && n !== root; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX;
    if ((ox === "auto" || ox === "scroll") && n.scrollWidth > n.clientWidth + 1) return true;
  }
  return false;
}

/** Taster S otvara i zatvara sistemski prozor; ne dok se kuca, uz modifikatore, ni preko drugog prozora (kazna). */
export function useSystemKey(setOpen: Dispatch<SetStateAction<boolean>>) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "s" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable='true']")) return;
      if (inFocusMode()) return;   // test, boss i simulacija nemaju meni
      if ([...document.querySelectorAll("dialog[open]")].some((d) => !d.classList.contains("sysw"))) return;
      e.preventDefault();
      setOpen((o) => !o);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}
