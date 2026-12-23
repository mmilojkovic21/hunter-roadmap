import { useState, type SubmitEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type StarStory, type StarStoryInput } from "../api";
import { ErrorBox } from "./common";
import { Window } from "./Window";
import { tr } from "../lib/i18n";

const PARTS = [
  { key: "situation", letter: "S", label: tr("Situacija", "Situation"), hint: tr("Kontekst, kratko: projekat, problem.", "Brief context: the project, the problem.") },
  { key: "task", letter: "T", label: tr("Zadatak", "Task"), hint: tr("Šta je trebalo postići.", "What had to be achieved.") },
  { key: "action", letter: "A", label: tr("Akcija", "Action"), hint: tr("Šta si TI uradio, u prvom licu. Najviše vremena ide ovde.", "What YOU did, in the first person. Spend most of the time here.") },
  { key: "result", letter: "R", label: tr("Rezultat", "Result"), hint: tr("Ishod, po mogućstvu sa brojem ili testom, i šta si naučio.", "The outcome, ideally with a number or a test, and what you learned.") },
] as const;

const EMPTY: StarStoryInput = { title: "", situation: "", task: "", action: "", result: "" };

/**
 * STAR priče (faza 3, stavka 8; vodič, pogl. 43): pripremljeni odgovori na „opiši situaciju kad si…”.
 * Lične su (po korisniku), čuvaju se na serveru i koristi ih simulacija intervjua.
 */
export function StarStories() {
  const qc = useQueryClient();
  const stories = useQuery({ queryKey: ["stories"], queryFn: api.stories });
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState<StarStoryInput>(EMPTY);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const done = () => {
    setEditing(null);
    setForm(EMPTY);
    void qc.invalidateQueries({ queryKey: ["stories"] });
  };
  const save = useMutation({
    mutationFn: () => (editing === "new" || editing === null ? api.createStory(form) : api.updateStory(editing, form)),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: api.deleteStory, onSuccess: done });

  function edit(story: StarStory | null) {
    save.reset();
    setEditing(story?.id ?? "new");
    setForm(story ? { title: story.title, situation: story.situation, task: story.task, action: story.action, result: story.result } : EMPTY);
  }

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <Window title={tr("STAR priče", "STAR stories")} badge="i" className="stories">
      <p className="muted stories-lead">
        {tr("Odgovori na „opiši situaciju kad si…”: Situacija, Zadatak, Akcija, Rezultat. Pripremi 4–5 priča (tehnički problem, greška, neslaganje, brzo učenje) i ispričaj svaku za oko minut.", "Answers to “tell me about a time when you…”: Situation, Task, Action, Result. Prepare 4–5 stories (a technical problem, a mistake, a disagreement, learning fast) and tell each one in about a minute.")}
      </p>

      {editing !== null ? (
        <form className="story-form" onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span className="win-label">{tr("Naslov", "Title")}</span>
            <input value={form.title} maxLength={120} required onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          {PARTS.map((p) => (
            <div key={p.key} className="field">
              <label className="field">
                <span className="win-label"><span className="story-letter">{p.letter}</span> {p.label}</span>
                <textarea rows={3} maxLength={2000} value={form[p.key]} aria-describedby={`hint-${p.key}`}
                  onChange={(e) => setForm({ ...form, [p.key]: e.target.value })} />
              </label>
              <span id={`hint-${p.key}`} className="field-hint">{p.hint}</span>
            </div>
          ))}
          {save.isError && <ErrorBox error={save.error} />}
          <div className="story-actions">
            <button type="submit" className="btn primary" disabled={save.isPending || !form.title.trim()}>
              {save.isPending ? tr("Čuvam…", "Saving…") : tr("Sačuvaj priču", "Save story")}
            </button>
            <button type="button" className="btn" onClick={() => setEditing(null)}>{tr("Odustani", "Cancel")}</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn primary" onClick={() => edit(null)}>{tr("Nova priča", "New story")}</button>
      )}

      {stories.isError && <ErrorBox error={stories.error} />}
      {stories.data?.length === 0 && editing === null && <p className="muted">{tr("Još nema priča.", "No stories yet.")}</p>}
      <ul className="story-list">
        {stories.data?.map((s) => (
          <li key={s.id}>
            <details>
              <summary>{s.title}</summary>
              <dl className="story-parts">
                {PARTS.map((p) => (
                  <div key={p.key}>
                    <dt><span className="story-letter">{p.letter}</span> {p.label}</dt>
                    <dd>{s[p.key] || <span className="muted">{tr("(prazno)", "(empty)")}</span>}</dd>
                  </div>
                ))}
              </dl>
              <div className="story-actions">
                <button type="button" className="btn" onClick={() => edit(s)}>{tr("Izmeni", "Edit")}</button>
                {confirmDelete === s.id ? (
                  <button type="button" className="btn story-delete" onClick={() => remove.mutate(s.id)}>{tr("Potvrdi brisanje", "Confirm deletion")}</button>
                ) : (
                  <button type="button" className="btn" onClick={() => setConfirmDelete(s.id)}>{tr("Obriši", "Delete")}</button>
                )}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Window>
  );
}
