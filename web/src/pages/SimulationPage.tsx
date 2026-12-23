import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type CardRating, type SimulationReport, type SimulationView } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { DungeonGate, useSfx } from "../components/Fx";
import { sfx } from "../lib/sfx";
import { InlineText } from "../components/InlineText";
import { Markdown } from "../components/Markdown";
import { Window } from "../components/Window";
import { useFocusMode } from "../components/focusMode";
import { plural, tr } from "../lib/i18n";

const RATINGS: { rating: CardRating; label: string }[] = [
  { rating: "Forgot", label: tr("Nisam znao", "Didn't know") },
  { rating: "Partial", label: tr("Delimično", "Partly") },
  { rating: "Knew", label: tr("Znao sam", "Knew it") },
];

/** Koraci simulacije: kartice redom, pa zadatak na tabli i STAR priča (ako postoje). */
type Part = { kind: "card"; index: number } | { kind: "board" } | { kind: "story" };

function partsOf(sim: SimulationView): Part[] {
  return [
    ...sim.cards.map((_, index) => ({ kind: "card" as const, index })),
    ...(sim.board ? [{ kind: "board" as const }] : []),
    ...(sim.story ? [{ kind: "story" as const }] : []),
  ];
}

/**
 * Simulacija intervjua (faza 3, stavka 9): 45 minuta, 10 kartica iz svih oblasti (server bira, prednost slabijim),
 * jedan zadatak na tabli i STAR priča, sve sa samoocenjivanjem. Izveštaj po oblastima se čuva (istorija ispod).
 * Kad vreme istekne, neocenjeno se računa kao „Nisam znao”, kao na pravom intervjuu.
 */
export function SimulationPage() {
  const qc = useQueryClient();
  const history = useQuery({ queryKey: ["simulations"], queryFn: api.simulations });
  const [sim, setSim] = useState<SimulationView | null>(null);
  const [report, setReport] = useState<SimulationReport | null>(null);

  const start = useMutation({
    mutationFn: api.startSimulation,
    onSuccess: (s) => {
      setReport(null);
      setSim(s);
    },
  });

  if (sim) {
    return (
      <Run
        sim={sim}
        onDone={(r) => {
          setSim(null);
          setReport(r);
          void qc.invalidateQueries({ queryKey: ["simulations"] });
        }}
      />
    );
  }

  return (
    <div className="arena">
      <Window title={tr("Simulacija intervjua", "Interview simulation")} level={1} glass>
        <p className="sim-lead">
          {tr("45 minuta kao na pravom tehničkom razgovoru: 10 pitanja iz svih oblasti (više iz slabijih), jedan zadatak na tabli i jedna tvoja STAR priča. Odgovaraj naglas, pa otvori odgovor i oceni se iskreno.", "45 minutes, like a real technical interview: 10 questions from every area (more from the weaker ones), one whiteboard task and one of your STAR stories. Answer out loud, then open the answer and rate yourself honestly.")}
        </p>
        <button type="button" className="btn primary" disabled={start.isPending} onClick={() => start.mutate()}>
          {start.isPending ? tr("Priprema…", "Preparing…") : tr("Započni simulaciju", "Start simulation")}
        </button>
        {start.isError && <ErrorBox error={start.error} />}
      </Window>

      {report && <ReportWindow report={report} title={tr("Izveštaj", "Report")} />}

      <Window title={tr("Istorija", "History")} badge="i">
        {history.isPending ? <Loading /> : history.isError ? <ErrorBox error={history.error} query={history} /> : history.data.length === 0 ? (
          <p className="muted">{tr("Još nema završenih simulacija.", "No completed simulations yet.")}</p>
        ) : (
          <table className="sim-history">
            <caption className="sr-only">{tr("Završene simulacije, najnovije prve", "Completed simulations, newest first")}</caption>
            <thead>
              <tr><th scope="col">{tr("Datum", "Date")}</th><th scope="col">{tr("Ukupno", "Overall")}</th><th scope="col">{tr("Po oblastima", "By area")}</th><th scope="col">{tr("Trajanje", "Duration")}</th></tr>
            </thead>
            <tbody>
              {history.data.map((h) => (
                <tr key={h.id}>
                  <td>{new Date(h.finishedAt).toLocaleDateString(tr("sr-Latn-RS", "en-GB"))}</td>
                  <td className="sim-overall">{h.overall}%</td>
                  <td>{h.areas.map((a) => `${a.name} ${a.percent}%`).join(" · ")}</td>
                  <td>{h.minutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Window>
    </div>
  );
}

function Run({ sim, onDone }: { sim: SimulationView; onDone: (r: SimulationReport) => void }) {
  useFocusMode(true);   // Run postoji samo dok simulacija traje; izveštaj opet ima meni
  const parts = partsOf(sim);
  const [step, setStep] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [cards, setCards] = useState<(CardRating | null)[]>(() => sim.cards.map(() => null));
  const [board, setBoard] = useState<CardRating | null>(null);
  const [story, setStory] = useState<CardRating | null>(null);
  const left = useRemaining(sim.endsAt);
  const total = Math.max(1, Math.round((new Date(sim.endsAt).getTime() - new Date(sim.startedAt).getTime()) / 1000));
  const timeUp = left <= 0;
  // Poslednji minut: tik svake sekunde, uz crveni prsten.
  useEffect(() => { if (left > 0 && left <= 60) sfx("timer"); }, [left]);

  const finish = useMutation({
    // Neocenjeno (isteklo vreme) se računa kao „Nisam znao”.
    mutationFn: () => api.finishSimulation(sim.id, cards.map((c) => c ?? "Forgot"), board, story),
    onSuccess: onDone,
  });

  const part = parts[step];
  const allDone = step >= parts.length;

  function rate(r: CardRating) {
    if (!part) return;
    if (part.kind === "card") setCards((prev) => prev.map((c, i) => (i === part.index ? r : c)));
    else if (part.kind === "board") setBoard(r);
    else setStory(r);
    setRevealed(false);
    setStep((s) => s + 1);
  }

  return (
    <div className="arena">
      <DungeonGate key={sim.id} label={tr("[ SIMULACIJA ] 45 MIN", "[ SIMULATION ] 45 MIN")} />
      <Window title={tr("Simulacija intervjua", "Interview simulation")} level={1} glass className="sim-head">
        <div className="arena-counts">
          <div className="arena-count sim-clock-box">
            <span className="win-label">{tr("Preostalo vreme", "Time left")}</span>
            {/* Prsten se troši do kraja; poslednji minut pulsira crveno (sim-danger). */}
            <div className={`sim-clock${left > 0 && left <= 60 ? " sim-danger" : ""}${timeUp ? " sim-over" : ""}`}>
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className="sim-ring-track" cx="50" cy="50" r="46" />
                <circle className="sim-ring" cx="50" cy="50" r="46" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - (100 * left) / total} />
              </svg>
              <span className={`arena-count-value${timeUp ? " sim-late" : ""}`} role="timer" aria-live="off">{clock(left)}</span>
            </div>
          </div>
          <div className="arena-count">
            <span className="win-label">{tr("Korak", "Step")}</span>
            <span className="arena-count-value">{Math.min(step + 1, parts.length)} / {parts.length}</span>
          </div>
        </div>
        {timeUp && <p className="auth-error" role="alert">{tr("[ SISTEM ] Vreme je isteklo. Završi simulaciju; neocenjeno se računa kao „Nisam znao”.", "[ SYSTEM ] Time is up. Finish the simulation; anything unrated counts as “Didn't know”.")}</p>}
      </Window>

      <Window title={allDone ? tr("Kraj", "The end") : part.kind === "card" ? tr("Pitanje", "Question") : part.kind === "board" ? tr("Zadatak na tabli", "Whiteboard task") : tr("STAR priča", "STAR story")} badge="?">
        {allDone || timeUp ? (
          <div className="sim-end">
            <p className="arena-question">{allDone ? tr("[ SISTEM ] Sve je ocenjeno.", "[ SYSTEM ] Everything is rated.") : tr("Kraj vremena.", "Time is up.")}</p>
            <button type="button" className="btn primary" disabled={finish.isPending} onClick={() => finish.mutate()}>
              {finish.isPending ? tr("Računam…", "Calculating…") : tr("Završi i vidi izveštaj", "Finish and see the report")}
            </button>
            {finish.isError && <ErrorBox error={finish.error} />}
          </div>
        ) : (
          <>
            {part.kind === "card" && (
              <>
                <span className="win-label">{sim.cards[part.index].areaName} · {tr("pogl.", "ch.")} {sim.cards[part.index].chapterId}</span>
                <p className="arena-question"><InlineText text={sim.cards[part.index].question} /></p>
                {revealed && <div className="arena-answer" role="region" aria-label={tr("Odgovor", "Answer")}><InlineText text={sim.cards[part.index].answer} /></div>}
              </>
            )}
            {part.kind === "board" && sim.board && (
              <>
                <span className="win-label">{sim.board.kind} · {sim.board.title}</span>
                <Markdown text={sim.board.prompt} />
                {revealed && (
                  <div className="arena-answer" role="region" aria-label={tr("Odgovor", "Answer")}>
                    <Markdown text={sim.board.solution} />
                    <Markdown text={tr(`**Zašto:** ${sim.board.why}`, `**Why:** ${sim.board.why}`)} />
                  </div>
                )}
              </>
            )}
            {part.kind === "story" && sim.story && (
              <>
                <span className="win-label">{tr("„Opiši situaciju kad si…”", "“Tell me about a time when you…”")}</span>
                <p className="arena-question">{sim.story.title}</p>
                <p className="muted">{tr("Ispričaj priču naglas za oko minut, po STAR-u, pa uporedi sa beleškom.", "Tell the story out loud in about a minute, using STAR, then compare it with your notes.")}</p>
                {revealed && (
                  <dl className="story-parts arena-answer" role="region" aria-label={tr("Odgovor", "Answer")}>
                    <div><dt>{tr("S · Situacija", "S · Situation")}</dt><dd>{sim.story.situation}</dd></div>
                    <div><dt>{tr("T · Zadatak", "T · Task")}</dt><dd>{sim.story.task}</dd></div>
                    <div><dt>{tr("A · Akcija", "A · Action")}</dt><dd>{sim.story.action}</dd></div>
                    <div><dt>{tr("R · Rezultat", "R · Result")}</dt><dd>{sim.story.result}</dd></div>
                  </dl>
                )}
              </>
            )}
            {revealed ? (
              <div className="arena-rate" role="group" aria-label={tr("Koliko si znao?", "How well did you know it?")}>
                {RATINGS.map((r) => (
                  <button key={r.rating} type="button" className={`btn arena-rate-${r.rating.toLowerCase()}`} onClick={() => rate(r.rating)}>
                    {r.label}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className="btn primary arena-reveal" onClick={() => setRevealed(true)}>{tr("Otkrij odgovor", "Reveal answer")}</button>
            )}
          </>
        )}
        {!sim.story && !allDone && (
          <p className="muted sim-hint">{tr("Nemaš STAR priču, pa je ovaj deo preskočen. Napravi je u", "You have no STAR story, so this part was skipped. Create one in the")} <Link to="/arena">{tr("Intervju areni", "Interview arena")}</Link>.</p>
        )}
      </Window>
    </div>
  );
}

/** Izveštaj posle simulacije: trake po oblastima rastu jedna za drugom (--i; nove animacije, izveštaj: A). */
function ReportWindow({ report, title }: { report: SimulationReport; title: string }) {
  useSfx("report");
  return (
    <Window title={title} badge="i" glass>
      <div className="arena-counts">
        <div className="arena-count"><span className="win-label">{tr("Ukupno", "Overall")}</span><span className="arena-count-value">{report.overall}%</span></div>
        <div className="arena-count"><span className="win-label">{tr("Trajanje", "Duration")}</span><span className="arena-count-value">{report.minutes} min</span></div>
        {report.board && <div className="arena-count"><span className="win-label">{tr("Tabla", "Whiteboard")}</span><span className="arena-count-value sim-small">{label(report.board)}</span></div>}
        {report.story && <div className="arena-count"><span className="win-label">STAR</span><span className="arena-count-value sim-small">{label(report.story)}</span></div>}
      </div>
      <ul className="arena-bars">
        {report.areas.map((a, i) => (
          <li key={a.key} className="sim-report-row" style={{ "--i": i } as CSSProperties}>
            <div className="arena-bar-head"><span>{a.name}</span><span className="arena-bar-pct">{a.percent}%</span></div>
            <div className="arena-bar" role="progressbar" aria-label={tr(`Rezultat: ${a.name}`, `Result: ${a.name}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.percent}>
              <span style={{ width: `${a.percent}%`, background: "var(--accent)" }} />
            </div>
            <span className="arena-bar-sub">{tr(`${a.cards} ${a.cards === 1 ? "pitanje" : "pitanja"}`, plural(a.cards, "question"))}</span>
          </li>
        ))}
      </ul>
    </Window>
  );
}

const label = (r: CardRating) => RATINGS.find((x) => x.rating === r)!.label;

/** Preostale sekunde do kraja; osvežava se svake sekunde. */
function useRemaining(endsAt: string): number {
  const end = new Date(endsAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.round((end - now) / 1000));
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
