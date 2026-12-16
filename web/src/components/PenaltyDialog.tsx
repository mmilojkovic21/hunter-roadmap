import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type DailyQuestTaskView } from "../api";
import { ErrorBox } from "./common";
import { Window } from "./Window";
import { useSfx } from "./Fx";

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
      <Window title="Kazneni zadatak" className="win-red">
        {/* Naslov dijaloga za čitače ekrana (Window već ima h2; ovaj id imenuje <dialog>). */}
        <span id="pen-dialog-title" className="sr-only">Kazneni zadatak</span>
        {!finished && (
          <>
            <p className="penalty-lead">
              Jučerašnji dnevni zadatak nije završen.<br />Pre nove lekcije sistem traži ponavljanje slabih tačaka.
            </p>
            <ul className="penalty-tasks">
              {tasks.map((t) => (
                <li key={t.chapterId + t.step}>
                  <span style={{ flex: 1 }}>Ponovi test: {t.chapterTitle}</span>
                  <span className="penalty-prog">[0/1]</span>
                </li>
              ))}
            </ul>
            <div className="penalty-time">
              <span className="win-label">Vreme</span>
              <strong>~{minutes} min</strong>
            </div>
            {skip.isError && <ErrorBox error={skip.error} />}
            {postpone.isError && <ErrorBox error={postpone.error} />}
            <div className="penalty-actions">
              <button type="button" className="btn primary" onClick={accept} autoFocus>Prihvati</button>
              <button type="button" className="btn" disabled={skip.isPending} onClick={() => skip.mutate()}>
                {skip.isPending ? "Sistem beleži…" : "Preskoči · niz se prekida"}
              </button>
              {tokens > 0 && (
                <button type="button" className="btn" disabled={postpone.isPending} onClick={() => postpone.mutate()}>
                  {postpone.isPending ? "Sistem beleži…" : `Žeton odlaganja (${tokens}) · kazna sutra`}
                </button>
              )}
            </div>
          </>
        )}
        {postpone.isSuccess && (
          <div className="penalty-result" role="status">
            <strong>KAZNA ODLOŽENA ZA SUTRA · NIZ {postpone.data.streakBefore}</strong>
            <span>Žeton je potrošen. Sutra ponavljanje ide pre nove lekcije.</span>
            {postpone.data.questCompleted && <span>Ostatak dnevnog zadatka je već urađen: zadatak je završen.</span>}
            <button type="button" className="btn primary" onClick={done} autoFocus>U redu</button>
          </div>
        )}
        {skip.isSuccess && (
          <div className="penalty-result" role="status">
            <strong>NIZ PREKINUT · {skip.data.streakBefore} → 0</strong>
            <span>Bez druge kazne. Nov niz kreće od prvog završenog koraka.</span>
            {skip.data.questCompleted && <span>Ostatak dnevnog zadatka je već urađen: zadatak je završen.</span>}
            <button type="button" className="btn primary" onClick={done} autoFocus>U redu</button>
          </div>
        )}
      </Window>
    </dialog>
  );
}
