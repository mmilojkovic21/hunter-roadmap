import type { ChapterRef, DailyQuestTaskView, DailyQuestView } from "../api";
import { STEP_LABEL } from "./quiz";

/** Naslov zadatka dana, isti u listi zadataka i u „Sledeći korak”. */
export function taskTitle(t: DailyQuestTaskView): string {
  if (t.step === null) return `Ponovi ${t.arenaCards} ${t.arenaCards === 1 ? "karticu" : "kartica"}: ${t.chapterTitle}`;
  return `${t.review ? "Ponovi test" : STEP_LABEL[t.step]}: ${t.chapterTitle}`;
}

export function taskHref(t: DailyQuestTaskView): string {
  if (t.step === null) return "/arena";
  const chapter = `/chapters/${encodeURIComponent(t.chapterId)}`;
  return t.step === "Test" ? `${chapter}/test` : chapter;
}

export interface NextStep { label: string; title: string; to: string; action: string }

/**
 * Jedna stvar koju treba uraditi sada: prvi nezavršen zadatak dana (kaznena ponavljanja su na početku liste),
 * a kad je dan završen ili zadatka nema, poglavlje u toku. Kad je sve očišćeno, mapa.
 */
export function nextStep(quest: DailyQuestView | null, current: ChapterRef | null): NextStep {
  const task = quest?.tasks.find((t) => !t.done);
  if (quest && task) {
    return {
      label: task.review ? "Prvo kazneni zadatak" : `Sledeći korak, zadatak ${quest.doneCount + 1} od ${quest.tasks.length}`,
      title: taskTitle(task), to: taskHref(task),
      action: task.xp > 0 ? `Kreni, ${task.step === null ? "do " : ""}+${task.xp} XP` : "Kreni",
    };
  }
  if (current) {
    return {
      label: quest?.completed ? "Današnji zadatak je završen. Ako želiš još:" : "Sledeći korak",
      title: current.title, to: `/chapters/${encodeURIComponent(current.id)}`, action: "Nastavi učenje",
    };
  }
  return { label: "Sve je očišćeno", title: "Izaberi šta želiš da ponoviš", to: "/map", action: "Otvori mapu" };
}
