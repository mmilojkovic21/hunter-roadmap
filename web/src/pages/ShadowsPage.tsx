import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ShadowRank } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { Window } from "../components/Window";
import { pushToast } from "../lib/toasts";
import { plural, tr } from "../lib/i18n";

/**
 * Pojava nove senke: na podu se iscrta krug sa znakovima, digne se ljubičasti stub, a silueta izroni iz poda
 * uz dva bleđa odjeka. Samo dekor, ne prima klikove; posle animacije nestane i kartica ostaje čista.
 */
function ShadowSmoke() {
  return (
    <span className="shadow-smoke" aria-hidden="true">
      <svg className="shadow-floor" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="56" />
        <circle cx="60" cy="60" r="44" />
        <polygon points="60,16 98,82 22,82" />
        <polygon points="60,104 22,38 98,38" />
      </svg>
      <i className="shadow-col" />
      <b className="shadow-figure e1" />
      <b className="shadow-figure e2" />
      <b className="shadow-figure" />
    </span>
  );
}

const RANK: Record<ShadowRank, { name: string; days: number }> = {
  Soldier: { name: tr("Vojnik", "Soldier"), days: 7 },
  Knight: { name: tr("Vitez", "Knight"), days: 14 },
  EliteKnight: { name: tr("Elitni vitez", "Elite knight"), days: 30 },
  Commander: { name: tr("Komandant", "Commander"), days: 60 },
};

/**
 * Vojska senki (faza 3, stavka 12; kanvas „15 · Vojska senki”): savladana poglavlja postaju senke. Kartice senki
 * idu do 60 dana i dolaze u arenu sa ostalima; snaga je udeo kartica koje nisu pale u poslednjih 60 dana.
 */
export function ShadowsPage() {
  const qc = useQueryClient();
  const army = useQuery({ queryKey: ["shadows"], queryFn: api.shadows });
  const [risen, setRisen] = useState<string | null>(null);
  const extract = useMutation({
    mutationFn: api.extractShadow,
    onSuccess: (s) => {
      setRisen(s.chapterId);   // animacija pojave nove senke
      pushToast(tr(`[ SISTEM ] Senka izvučena: ${s.title}`, `[ SYSTEM ] Shadow extracted: ${s.title}`));
      void qc.invalidateQueries({ queryKey: ["shadows"] });
    },
  });

  if (army.isPending) return <Loading shape="tiles" />;
  if (army.isError) return <ErrorBox error={army.error} query={army} />;
  const a = army.data;

  return (
    <div className="arena">
      <Window title={tr("Vojska senki", "Shadow army")} level={1} glass>
        <div className="arena-counts">
          <div className="arena-count"><span className="win-label">{tr("Senke", "Shadows")}</span><span className="arena-count-value">{a.shadows.length}</span></div>
          <div className="arena-count"><span className="win-label">{tr("Prosečna snaga", "Average strength")}</span><span className="arena-count-value">{a.averageStrength}%</span></div>
          <div className="arena-count"><span className="win-label">{tr("Kartice senki danas", "Shadow cards today")}</span><span className="arena-count-value">{a.shadowCardsToday}</span></div>
        </div>
        <p className="muted shadow-lead">
          {tr("Savladano poglavlje postaje senka: kartice tada idu do 60 dana (vojnik 7, vitez 14, elitni vitez 30, komandant 60). Ponavljaju se u",
            "A mastered chapter becomes a shadow: its cards then go up to 60 days (soldier 7, knight 14, elite knight 30, commander 60). You review them in the")}{" "}
          <Link to="/arena">{tr("areni", "arena")}</Link>{" "}
          {tr("sa ostalima. „Nisam znao” spušta snagu; na 0% senka se raspušta.", "with the rest. “Didn't know” lowers the strength; at 0% the shadow is dissolved.")}
        </p>
      </Window>

      <Window title={tr("Senke", "Shadows")} badge="i">
        {a.shadows.length === 0 ? <p className="muted">{tr("Još nema senki. Izvuci prvu kad je poglavlje spremno.", "No shadows yet. Extract your first one when a chapter is ready.")}</p> : (
          <ul className="shadow-grid">
            {a.shadows.map((s) => (
              <li key={s.chapterId} className={`shadow-card${s.weak ? " weak" : ""}${risen === s.chapterId ? " fx-rise" : ""}`}>
                {risen === s.chapterId && <ShadowSmoke />}
                <span className="win-label">{tr(`${RANK[s.rank].name} · ${RANK[s.rank].days} dana`, `${RANK[s.rank].name} · ${RANK[s.rank].days} days`)}</span>
                <h3 className="shadow-name">{s.title}</h3>
                <div className="arena-bar" role="progressbar" aria-label={tr(`Snaga: ${s.title}`, `Strength: ${s.title}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.strength}>
                  <span style={{ width: `${s.strength}%`, background: s.weak ? "#ff6b81" : "var(--accent)" }} />
                </div>
                <span className="arena-bar-sub">{tr("Snaga", "Strength")} {s.strength}%{s.weak ? tr(" · slaba", " · weak") : ""} · {tr(`${s.cards} kartica`, plural(s.cards, "card"))} · {s.dueToday} {tr("danas", "today")}</span>
              </li>
            ))}
          </ul>
        )}
      </Window>

      <Window title={tr("Spremno za izvlačenje", "Ready to extract")} badge="!">
        <p className="muted shadow-lead">{tr("Uslovi: najbolji test bar 90%, vežba završena i sve kartice bar jednom na razmaku od 7 dana.", "Requirements: a best test score of at least 90%, the exercise completed, and every card at a 7-day interval at least once.")}</p>
        {extract.isError && <ErrorBox error={extract.error} />}
        <ul className="shadow-candidates">
          {a.candidates.map((c) => (
            <li key={c.chapterId} className={c.ready ? "ready" : ""}>
              <div className="shadow-cand-info">
                <strong>{c.chapterId} · {c.title}</strong>
                <span className="muted">
                  Test {c.bestPercent ?? 0}% {(c.bestPercent ?? 0) >= 90 ? "✓" : "✗"} · {tr("Vežba", "Exercise")} {c.exerciseDone ? "✓" : "✗"} · {tr("Kartice", "Cards")} {c.cardsReady}/{c.cards} {c.cardsReady === c.cards ? "✓" : "✗"}
                </span>
              </div>
              {c.ready && (
                <button type="button" className="btn primary" disabled={extract.isPending} onClick={() => extract.mutate(c.chapterId)}>{tr("Izvuci senku", "Extract shadow")}</button>
              )}
            </li>
          ))}
        </ul>
      </Window>
    </div>
  );
}
