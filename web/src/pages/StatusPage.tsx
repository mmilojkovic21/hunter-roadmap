import { Link } from "react-router";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type DailyQuestTaskView, type StatusView } from "../api";
import { ErrorBox, Loading, STATUS_LABEL } from "../components/common";
import { Icon } from "../components/Icon";
import { isPenaltyActive } from "../lib/menu";
import { Flame, useCountUp, useNewSince, useRankChanged, useSeenNumbers, useSfx } from "../components/Fx";
import { sfx } from "../lib/sfx";
import { Window } from "../components/Window";
import { PenaltyDialog } from "../components/PenaltyDialog";
import { InlineText } from "../components/InlineText";
import { nextStep, taskHref, taskTitle } from "../lib/nextStep";
import { heatLevel } from "../lib/quiz";
import { plural, tr } from "../lib/i18n";

const HEAT_ALPHA = [0, 0.25, 0.45, 0.7, 1];

/** Vreme do ponoći po satu uređaja, za odbrojavanje u upozorenju o kaznenom zadatku. */
function useTimeToMidnight() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const sec = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  return [sec / 3600, (sec % 3600) / 60, sec % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
}

/** Slova između starog i novog ranga dok se „točak” vrti (samo izgled; pravi rang dolazi sa API-ja). */
const REEL = ["S", "A", "B", "C", "D", "E"];

/**
 * Romb ranga (zadržan u Sistemu 2.0). Kad se rang promeni od poslednjeg prikaza statusa: ivica romba se iscrta,
 * slova se vrte kao na točku od starog do novog ranga i stanu uz bljesak u boji ranga („kovanje”).
 */
function RankBadge({ packId, rank }: { packId: string; rank: string }) {
  const previous = useRankChanged(packId, rank);
  const changed = previous !== null;
  useSfx("rank", changed);
  const strip = changed ? [previous, ...REEL.filter((c) => c !== previous && c !== rank).slice(0, 3), rank] : [];
  return (
    <div className={`rank${changed ? " fx-rank-up" : ""}`} data-rank={rank} role="img" aria-label={tr(`Rang ${rank}`, `Rank ${rank}`)}>
      {changed && (
        <>
          <svg className="rank-draw" viewBox="0 0 92 92" aria-hidden="true"><rect x="1" y="1" width="90" height="90" /></svg>
          <span className="rank-reel" aria-hidden="true">
            <span className="rank-reel-strip" style={{ "--n": strip.length - 1 } as CSSProperties}>
              {strip.map((c, i) => <span key={i}>{c}</span>)}
            </span>
          </span>
          <i className="rank-hit" aria-hidden="true" />
        </>
      )}
      <span className="rank-letter" aria-hidden="true">{rank}</span>
    </div>
  );
}

/** Lokalni datum (YYYY-MM-DD), isti oblik kao u boot ekranu. */
const localToday = () => new Date().toLocaleDateString("sv");

/**
 * Aktivan kazneni zadatak: crveni prozor se sam otvori jednom dnevno, a posle „Prihvati” ili Esc
 * ostaje crvena tabla sa dugmetom za ponovno otvaranje. Šta je viđeno pamti pregledač (udobnost, ne stanje igre).
 */
function PenaltyGate({ packId, reviews }: { packId: string; reviews: DailyQuestTaskView[] }) {
  const key = `hunter.penalty.seen.${packId}`;
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== localToday(); } catch { return true; }
  });
  const close = () => {
    setOpen(false);
    try { localStorage.setItem(key, localToday()); } catch { /* prozor će se samo ponovo otvoriti */ }
  };
  return (
    <>
      {open && <PenaltyDialog tasks={reviews} onClose={close} />}
      <section className="penalty" aria-labelledby="pen-h">
        <h2 id="pen-h" className="penalty-title">{tr("[ KAZNA ] KAZNENI ZADATAK AKTIVAN", "[ PENALTY ] PENALTY QUEST ACTIVE")}</h2>
        <span className="penalty-text">
          {tr("Jučerašnji dnevni zadatak nije završen. Pre nove lekcije ponovi slabe tačke:", "Yesterday's daily quest wasn't completed. Review your weak points before a new lesson:")}
          {" "}{tr(reviews.length === 1 ? "1 test" : `${reviews.length} testa`, plural(reviews.length, "test"))} (~{reviews.reduce((sum, t) => sum + t.minutes, 0)} min), {tr("na vrhu dnevnog zadatka.", "at the top of the daily quest.")}
        </span>
        <div><button type="button" className="btn" onClick={() => setOpen(true)}>{tr("Otvori prozor kazne", "Open the penalty window")}</button></div>
      </section>
    </>
  );
}

const points = (n: number) => tr(n === 1 ? "1 slobodan poen" : `${n} slobodna poena`, plural(n, "free point"));

/**
 * Brojke sa statusa koje se pamte između poseta, da bi se nova vrednost odbrojala od stare. Niz i titula su
 * dodati kasnije (Animacije sistema 3), pa ih stari zapis nema: tada nema ni animacije.
 */
interface SeenStatus { level: number; xp: number; points: number; stats: Record<string, number>; streak?: number; title?: string | null }

/**
 * Brojke koje se odbrojavaju od poslednje viđene vrednosti. Jedan poziv za celu stranu, jer se viđeno upisuje
 * pri čitanju, a prikazuju ga i traka na vrhu (nivo, XP, niz) i prozor STATUS (statistike, poeni, titula).
 */
function useStatusNumbers(s: StatusView) {
  const seen = useSeenNumbers<SeenStatus>(`hunter.seen.${s.pack.id}`, {
    level: s.level.level, xp: s.level.xpIntoLevel, points: s.freePoints,
    stats: Object.fromEntries(s.stats.map((st) => [st.key, st.value])),
    streak: s.streak, title: s.activeTitle,
  });
  // Nov dan u nizu i nova titula od poslednjeg pogleda na status („Animacije sistema 3”, nove animacije: A).
  const streakFrom = seen?.streak !== undefined && seen.streak < s.streak ? seen.streak : null;
  const newTitle = seen !== null && "title" in seen && !!s.activeTitle && seen.title !== s.activeTitle;
  useSfx("streak", streakFrom !== null);
  useSfx("title", newTitle && streakFrom === null);
  const level = useCountUp(s.level.level, seen?.level);
  // Posle level-up-a XP u nivou je manji nego pre, pa traka kreće od nule umesto da se „vraća”.
  const xp = useCountUp(s.level.xpIntoLevel, seen && seen.level === s.level.level ? seen.xp : 0);
  const freePoints = useCountUp(s.freePoints, seen?.points);
  return { seen, streakFrom, newTitle, level, xp, freePoints };
}

type StatusNumbers = ReturnType<typeof useStatusNumbers>;

/**
 * Vrh strane: levo jedina stvar koja svetli, sledeći korak (lib/nextStep.ts); desno mirna traka ko si:
 * romb ranga, nivo, XP i niz. Tu su jer se posle učenja menjaju, pa se njihove animacije vide bez skrolovanja.
 */
function StatusTop({ s, n }: { s: StatusView; n: StatusNumbers }) {
  const next = nextStep(s.dailyQuest, s.current);
  const filled = Math.round((n.xp / s.level.xpForNextLevel) * 20);
  return (
    <div className="status-top">
      <section className="next-step" aria-labelledby="next-h">
        <span className="next-step-label">{next.label}</span>
        <h2 id="next-h" className="next-step-title">{next.title}</h2>
        <Link className="btn next-step-go" to={next.to}>{next.action} <Icon name="arrow" /></Link>
      </section>
      <section className="status-strip" aria-label={tr("Rang i nivo", "Rank and level")}>
        <RankBadge packId={s.pack.id} rank={s.rank} />
        <div className="status-level">
          <span className="status-level-num">{n.level}</span>
          <span className="win-label">{tr("Nivo", "Level")}</span>
        </div>
        <div className="status-xp">
          <div className="row between">
            <span className="win-label">XP</span>
            <span className="status-xp-val">{n.xp} / {s.level.xpForNextLevel}</span>
          </div>
          <div className="xp-cells" role="progressbar" aria-label={tr("XP do sledećeg nivoa", "XP to the next level")}
            aria-valuenow={s.level.percent} aria-valuemin={0} aria-valuemax={100}>
            {Array.from({ length: 20 }, (_, i) => <span key={i} className={i < filled ? "on" : ""} />)}
          </div>
          <span className={`status-streak${n.streakFrom !== null ? " fx-streak" : ""}`}>
            {/* Plamen treperi dok je niz živ; dok danas nema XP-a mirniji je i bleđi, bez varnica.
                Nov dan u nizu: plamen se rasplamsa, a broj se zarola sa starog na novi. */}
            <Flame streak={s.streak} todayXp={s.todayXp} />
            {n.streakFrom !== null
              ? <span className="streak-roll"><span aria-hidden="true">{n.streakFrom}</span><span>{s.streak}</span></span>
              : s.streak} {tr(s.streak === 1 ? "dan" : "dana", s.streak === 1 ? "day" : "days")} · {tr(`danas +${s.todayXp} XP`, `+${s.todayXp} XP today`)}
          </span>
        </div>
      </section>
    </div>
  );
}

/** Prozor STATUS: levo podaci o igraču, desno statistike sa „+” i slobodni poeni. Rang, nivo i XP su na vrhu strane. */
function StatusWindow({ s, n }: { s: StatusView; n: StatusNumbers }) {
  const qc = useQueryClient();
  const allocate = useMutation({
    mutationFn: api.allocatePoint,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["status"] }),
  });
  const { seen, newTitle, freePoints } = n;

  return (
    <Window title="Status" className="win-quiet">
      <div className="status-grid">
        <div className="status-main">
          <dl className="status-data">
            <dt className="win-label">{tr("Ime", "Name")}</dt><dd>Hunter</dd>
            {s.activeTitle && (<><dt className="win-label">{tr("Titula", "Title")}</dt>
              <dd className={`status-title${newTitle ? " fx-type" : ""}`} style={{ "--n": s.activeTitle.length } as CSSProperties}>{s.activeTitle}</dd></>)}
            <dt className="win-label">{tr("Klasa", "Class")}</dt><dd>{s.pack.title}</dd>
            <dt className="win-label">{tr("Rang", "Rank")}</dt>
            <dd>
              {tr(`Hunter ${s.rank}-ranga`, `${s.rank}-rank Hunter`)}
              {s.nextRank
                ? tr(` · ${s.nextRank} na ${s.nextRankAtPct}% očišćenih (sada ${s.completionPct}%)`, ` · ${s.nextRank} at ${s.nextRankAtPct}% cleared (now ${s.completionPct}%)`)
                : tr(" · najviši rang", " · highest rank")}
            </dd>
            <dt className="win-label">XP</dt><dd>{tr(`Ukupno ${s.level.totalXp}`, `${s.level.totalXp} total`)}</dd>
          </dl>
        </div>

        <div className="status-stats">
          {allocate.isError && <ErrorBox error={allocate.error} />}
          <ul className="stat-list" aria-label={tr("Statistike", "Stats")}>
            {s.stats.map((st) => (
              <StatRow key={st.key} st={st} from={seen?.stats[st.key]}
                canAdd={s.freePoints > 0 && !allocate.isPending} onAdd={() => allocate.mutate(st.key)} />
            ))}
          </ul>
          <div className="status-points">
            <span>{tr("SLOBODNI POENI:", "FREE POINTS:")} <strong>{freePoints}</strong></span>
            <span className="muted">{tr("Dodeli ih oblasti na koju se fokusiraš ove nedelje.", "Assign them to the area you're focusing on this week.")}</span>
          </div>
        </div>
      </div>
    </Window>
  );
}

function StatRow({ st, from, canAdd, onAdd }: {
  st: StatusView["stats"][number]; from?: number; canAdd: boolean; onAdd: () => void;
}) {
  const value = useCountUp(st.value, from);
  // Dodeljen poen (vrednost porasla dok je stranica otvorena): red zasvetli, cifra se prevrne, „+N” ispliva.
  const [bump, setBump] = useState<{ n: number; by: number } | null>(null);
  const prev = useRef(st.value);
  useEffect(() => {
    if (st.value > prev.current) {
      setBump((b) => ({ n: (b?.n ?? 0) + 1, by: st.value - prev.current }));
      sfx("point");
    }
    prev.current = st.value;
  }, [st.value]);
  return (
    <li className={`stat-row${bump ? " fx-point" : ""}`}>
      {bump && <i key={bump.n} className="stat-flash" aria-hidden="true" />}
      {bump && <span key={`p${bump.n}`} className="stat-plus" aria-hidden="true">+{bump.by}</span>}
      <span className="stat-key" style={{ color: st.color }}>{st.key}</span>
      <span className="stat-name">
        <span>{st.name}</span>
        <span className="muted" style={{ fontSize: 13 }}>
          {st.done} / {st.total} {tr("poglavlja", "chapters")}{st.points > 0 && ` · ${tr(`${st.points} ${st.points === 1 ? "poen" : "poena"}`, plural(st.points, "point"))}`}
        </span>
      </span>
      <span key={bump?.n ?? 0} className="stat-val">{value}</span>
      <button type="button" className="stat-add" aria-label={tr(`Dodeli poen: ${st.name}`, `Assign a point: ${st.name}`)} disabled={!canAdd} onClick={onAdd}>
        <span aria-hidden="true">+</span>
      </button>
    </li>
  );
}

/** Prozor DNEVNI ZADATAK (kanvas „9 · Sistem 2.0”), sa upozorenjem o kazni na dnu kao na kanvasu. */
/** Ključ zadatka dana: dan + poglavlje + korak (arena nema korak). */
const taskKey = (day: string, t: DailyQuestTaskView) => `${day}:${t.chapterId}:${t.step ?? "arena"}${t.review ? ":r" : ""}`;

function QuestWindow({ packId, quest, penaltyWarning }: { packId: string; quest: StatusView["dailyQuest"]; penaltyWarning: boolean }) {
  const timeLeft = useTimeToMidnight();
  // Zadaci završeni od poslednjeg pogleda na status: žig ✓ i segment trake se napuni (jednom, ne pri svakom ulasku).
  const done = quest?.tasks.filter((t) => t.done).map((t) => taskKey(quest.day, t));
  const fresh = useNewSince(quest ? `hunter.quest.${packId}` : undefined, done);
  useSfx("check", fresh.size > 0);
  return (
    <Window title={tr("Dnevni zadatak", "Daily quest")} className="win-quiet">
      {!quest && <span className="muted">{tr("Sve je očišćeno. Učitaj novi paket u Biblioteci.", "Everything is cleared. Load a new pack in the Library.")}</span>}
      {quest && (
        <>
          <span className="win-label quest-goal">{tr("Cilj: završi sve zadatke pre ponoći", "Goal: finish every task before midnight")}</span>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
            {quest.tasks.map((t) => (
              <li key={t.chapterId + (t.step ?? "arena")}>
                <Link className={`quest-task${t.done ? " done" : ""}${t.review ? " review" : ""}${fresh.has(taskKey(quest.day, t)) ? " fx-tick" : ""}`}
                  to={taskHref(t)}>
                  <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>
                      <span className="sr-only">{t.done ? tr("Urađeno: ", "Done: ") : tr("Nije urađeno: ", "Not done: ")}</span>
                      {taskTitle(t)}
                    </span>
                    <span className="muted" style={{ fontSize: 13 }}>
                      {t.review ? tr("Kazneni zadatak · slabe tačke", "Penalty quest · weak points") : t.step === null ? tr(`Pitanja sa intervjua · do +${t.xp} XP`, `Interview questions · up to +${t.xp} XP`) : tr(`Poglavlje ${t.chapterId} · +${t.xp} XP`, `Chapter ${t.chapterId} · +${t.xp} XP`)} · ~{t.minutes} min
                    </span>
                  </span>
                  {/* [x/1] kao na kanvasu; stanje za čitač ekrana je već u sr-only tekstu iznad. */}
                  <span className="quest-prog" aria-hidden="true">[{t.done ? 1 : 0}/1]</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="quest-segs" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${quest.tasks.length}, 1fr)` }}>
            {quest.tasks.map((t) => (
              <i key={taskKey(quest.day, t)} className={`${t.done ? "on" : ""}${fresh.has(taskKey(quest.day, t)) ? " fresh" : ""}`} />
            ))}
          </div>
          <div className="row between quest-foot">
            <span className="win-label">{tr("Nagrada", "Reward")}</span>
            <span>
              {quest.doneCount}/{quest.tasks.length} · +{quest.tasks.filter((t) => t.done).reduce((sum, t) => sum + t.xp, 0)} XP
              {" "}· +{points(quest.rewardPoints)}
            </span>
          </div>
          {quest.completed && (
            <span style={{ fontSize: 14, color: "var(--ok)" }}>{tr(`Zadatak završen! Osvojen ${points(quest.rewardPoints)}.`, `Quest completed! You earned ${points(quest.rewardPoints)}.`)}</span>
          )}
          {penaltyWarning && (
            <div className="quest-warn">
              <strong>{tr("UPOZORENJE", "WARNING")}</strong>
              <span>{tr("Nezavršen zadatak donosi kazneni zadatak: sutra prvo 20 minuta ponavljanja slabih tačaka.", "An unfinished quest brings a penalty quest: tomorrow starts with 20 minutes of reviewing weak points.")}</span>
              <span className="quest-warn-time" aria-live="off">{tr(`Preostalo vreme: ${timeLeft}`, `Time left: ${timeLeft}`)}</span>
            </div>
          )}
        </>
      )}
    </Window>
  );
}

export function StatusPage() {
  const q = useQuery({ queryKey: ["status"], queryFn: api.status });
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorBox error={q.error} query={q} />;
  // Poseban deo, jer hook-ovi za odbrojavanje traže učitan status.
  return <StatusBoard s={q.data} />;
}

function StatusBoard({ s }: { s: StatusView }) {
  const numbers = useStatusNumbers(s);
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const quest = s.dailyQuest;
  const reviews = quest?.tasks.filter((t) => t.review) ?? [];
  const penaltyActive = isPenaltyActive(quest);
  // Upozorenje za sutra: kazna je uključena, a današnji zadatak još nije završen.
  const penaltyWarning = !penaltyActive && settings.data?.penaltyEnabled === true && quest !== null && !quest.completed;
  const weeks = Array.from({ length: 12 }, (_, w) => s.activity.slice(w * 7, w * 7 + 7));

  return (
    <>
      <header className="status-hello">
        <h1 className="title">{tr("Dobro došao nazad, Hunteru", "Welcome back, Hunter")}</h1>
        <span className="muted">{tr(`${s.pack.title} · ${s.doneChapters} / ${s.totalChapters} poglavlja očišćeno`, `${s.pack.title} · ${s.doneChapters} / ${s.totalChapters} chapters cleared`)}</span>
      </header>

      <StatusTop s={s} n={numbers} />

      <div className="grid" style={{ ["--min" as string]: "380px" }}>
        <QuestWindow packId={s.pack.id} quest={quest} penaltyWarning={penaltyWarning} />

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {penaltyActive && <PenaltyGate packId={s.pack.id} reviews={reviews.filter((t) => !t.done)} />}
          <section className="card" aria-labelledby="dungeon-h">
            <div className="row between">
              <h2 id="dungeon-h" style={{ fontSize: 20 }}>{tr("Trenutni dungeon", "Current dungeon")}</h2>
              <span className="muted" style={{ fontSize: 13 }}>{s.currentRegionTitle}</span>
            </div>
            {s.currentLevel.map((c) => (
              <Link key={c.id} className="list-row" to={`/chapters/${encodeURIComponent(c.id)}`}>
                <span className={`badge ${c.status}`}>{c.id}</span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontWeight: 600 }}>{c.title}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{c.subtitle || (c.external ? tr("lekcija u vodiču", "lesson in the guide") : "")}</span>
                </span>
                <span className={`state-${c.status}`} style={{ fontSize: 13, fontWeight: 600 }}>{STATUS_LABEL[c.status]}</span>
              </Link>
            ))}
            <Link to="/map" style={{ fontWeight: 600, minHeight: 44, display: "flex", alignItems: "center" }}>{tr("Otvori celu mapu →", "Open the full map →")}</Link>
          </section>
        </div>
      </div>

      <StatusWindow s={s} n={numbers} />

      <div className="grid" style={{ ["--min" as string]: "380px" }}>
        <section className="card weak" aria-labelledby="weak-h">
          <h2 id="weak-h" style={{ fontSize: 20 }}>{tr("Slabe tačke", "Weak points")}</h2>
          {s.weakPoints.length === 0 && <span className="muted">{tr("Nema netačnih odgovora u poslednjim testovima.", "No wrong answers in your recent tests.")}</span>}
          {s.weakPoints.map((w, i) => (
            <Link key={i} className="list-row" to={`/chapters/${encodeURIComponent(w.chapterId)}`}>
              <span style={{ fontFamily: "var(--mono)", fontSize: 13, color: "var(--bad)", minWidth: 40 }}>{w.chapterId}</span>
              <span style={{ flex: 1, fontSize: 14 }}><InlineText text={w.question} /></span>
            </Link>
          ))}
        </section>

        <section className="card" aria-labelledby="act-h">
          <h2 id="act-h" style={{ fontSize: 20 }}>{tr("Aktivnost · 12 nedelja", "Activity · 12 weeks")}</h2>
          <div className="heat" role="img" aria-label={tr("XP po danima u poslednjih 12 nedelja", "XP per day over the last 12 weeks")}>
            {weeks.map((w, i) => (
              <div key={i} className="heat-col">
                {w.map((d) => {
                  const a = HEAT_ALPHA[heatLevel(d.xp)];
                  return <span key={d.day} title={`${d.day}: ${d.xp} XP`}
                    style={{ background: a === 0 ? "#161d30" : `rgba(var(--accent-rgb), ${a})` }} />;
                })}
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
