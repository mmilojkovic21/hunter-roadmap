import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type DailyQuestTaskView } from "../api";
import { ErrorBox } from "./common";
import { Window } from "./Window";
import { useSfx } from "./Fx";
import { tr } from "../lib/i18n";

/**
 * Kazneni zadatak kao crveni prozor sistema (kanvas „13 · Kazneni zadatak”). Pravi <dialog> sa showModal():
 * pregledač sam drži fokus unutra, Esc zatvara, a ostatak stranice je nedostupan dok je otvoren.
 * Tri crvena bljeska su na ::backdrop, roletne se spuste preko stranice (styles.css); uz smanjene pokrete ostaje samo fade.
 * „PRIHVATI” vodi na prvo ponavljanje; „PRESKOČI” zove API (niz se odmah prekida, druge kazne nema).
 * Žeton odlaganja iz inventara (faza 3, stavka 11) seli kaznu na sutra, a niz ostaje.
 */
export function PenaltyDialog({ tasks, onClose }: { tasks: DailyQuestTaskView[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const skip = useMutation({ mutationFn: api.skipPenalty });
  const postpone = useMutation({ mutationFn: api.postponePenalty });
  const inventory = useQuery({ queryKey: ["inventory"], queryFn: api.inventory });
  const tokens = inventory.data?.items.find((i) => i.key === "token")?.count ?? 0;
  const finished = skip.isSuccess || postpone.isSuccess;
  useSfx("penalty");

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  const minutes = tasks.reduce((sum, t) => sum + t.minutes, 0);
  const first = tasks[0];
  const accept = () => {
    onClose();
    if (first) navigate(first.step === "Test" ? `/chapters/${encodeURIComponent(first.chapterId)}/test` : `/chapters/${encodeURIComponent(first.chapterId)}`);
  };
  // Status se osvežava tek pri zatvaranju poruke: posle osvežavanja kazna više nije aktivna i prozor nestaje.
  const done = () => { onClose(); qc.invalidateQueries({ queryKey: ["status"] }); qc.invalidateQueries({ queryKey: ["inventory"] }); };

  return (
    <dialog ref={ref} className="penalty-dialog" aria-labelledby="pen-dialog-title"
      onCancel={(e) => { e.preventDefault(); if (finished) done(); else onClose(); }}>
      {/* Crvene roletne zaključaju stranicu iza prozora (styles.css, „Animacije sistema 3”): samo dekor. */}
      <i className="penalty-shut t" aria-hidden="true" />
      <i className="penalty-shut b" aria-hidden="true" />
      <Window title={tr("Kazneni zadatak", "Penalty quest")} className="win-red">
        {/* Naslov dijaloga za čitače ekrana (Window već ima h2; ovaj id imenuje <dialog>). */}
        <span id="pen-dialog-title" className="sr-only">{tr("Kazneni zadatak", "Penalty quest")}</span>
        {!finished && (
          <>
            <p className="penalty-lead">
              {tr("Jučerašnji dnevni zadatak nije završen.", "Yesterday's daily quest wasn't completed.")}<br />{tr("Pre nove lekcije sistem traži ponavljanje slabih tačaka.", "Before a new lesson, the system asks you to review your weak points.")}
            </p>
            <ul className="penalty-tasks">
              {tasks.map((t) => (
                <li key={t.chapterId + t.step}>
                  <span style={{ flex: 1 }}>{tr(`Ponovi test: ${t.chapterTitle}`, `Retake the test: ${t.chapterTitle}`)}</span>
                  <span className="penalty-prog">[0/1]</span>
                </li>
              ))}
            </ul>
            <div className="penalty-time">
              <span className="win-label">{tr("Vreme", "Time")}</span>
              <strong>~{minutes} min</strong>
            </div>
            {skip.isError && <ErrorBox error={skip.error} />}
            {postpone.isError && <ErrorBox error={postpone.error} />}
            <div className="penalty-actions">
              <button type="button" className="btn primary" onClick={accept} autoFocus>{tr("Prihvati", "Accept")}</button>
              <button type="button" className="btn" disabled={skip.isPending} onClick={() => skip.mutate()}>
                {skip.isPending ? tr("Sistem beleži…", "The system is recording…") : tr("Preskoči · niz se prekida", "Skip · the streak breaks")}
              </button>
              {tokens > 0 && (
                <button type="button" className="btn" disabled={postpone.isPending} onClick={() => postpone.mutate()}>
                  {postpone.isPending ? tr("Sistem beleži…", "The system is recording…") : tr(`Žeton odlaganja (${tokens}) · kazna sutra`, `Postponement token (${tokens}) · penalty tomorrow`)}
                </button>
              )}
            </div>
          </>
        )}
        {postpone.isSuccess && (
          <div className="penalty-result" role="status">
            <strong>{tr(`KAZNA ODLOŽENA ZA SUTRA · NIZ ${postpone.data.streakBefore}`, `PENALTY POSTPONED TO TOMORROW · STREAK ${postpone.data.streakBefore}`)}</strong>
            <span>{tr("Žeton je potrošen. Sutra ponavljanje ide pre nove lekcije.", "The token is spent. Tomorrow the review comes before a new lesson.")}</span>
            {postpone.data.questCompleted && <span>{tr("Ostatak dnevnog zadatka je već urađen: zadatak je završen.", "The rest of the daily quest is already done, so the quest is complete.")}</span>}
            <button type="button" className="btn primary" onClick={done} autoFocus>{tr("U redu", "OK")}</button>
          </div>
        )}
        {skip.isSuccess && (
          <div className="penalty-result" role="status">
            <strong>{tr(`NIZ PREKINUT · ${skip.data.streakBefore} → 0`, `STREAK BROKEN · ${skip.data.streakBefore} → 0`)}</strong>
            <span>{tr("Bez druge kazne. Nov niz kreće od prvog završenog koraka.", "No other penalty. A new streak starts with the first step you complete.")}</span>
            {skip.data.questCompleted && <span>{tr("Ostatak dnevnog zadatka je već urađen: zadatak je završen.", "The rest of the daily quest is already done, so the quest is complete.")}</span>}
            <button type="button" className="btn primary" onClick={done} autoFocus>{tr("U redu", "OK")}</button>
          </div>
        )}
      </Window>
    </dialog>
  );
}
