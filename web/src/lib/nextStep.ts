import type { ChapterRef, DailyQuestTaskView, DailyQuestView } from "../api";
import { STEP_LABEL } from "./quiz";
import { plural, tr } from "./i18n";

/** Naslov zadatka dana, isti u listi zadataka i u „Sledeći korak”. */
export function taskTitle(t: DailyQuestTaskView): string {
  if (t.step === null) return tr(`Ponovi ${t.arenaCards} ${t.arenaCards === 1 ? "karticu" : "kartica"}: ${t.chapterTitle}`, `Review ${plural(t.arenaCards ?? 0, "card")}: ${t.chapterTitle}`);
  return `${t.review ? tr("Ponovi test", "Retake the test") : STEP_LABEL[t.step]}: ${t.chapterTitle}`;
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
      label: task.review ? tr("Prvo kazneni zadatak", "Penalty quest first") : tr(`Sledeći korak, zadatak ${quest.doneCount + 1} od ${quest.tasks.length}`, `Next step, task ${quest.doneCount + 1} of ${quest.tasks.length}`),
      title: taskTitle(task), to: taskHref(task),
      action: task.xp > 0 ? tr(`Kreni, ${task.step === null ? "do " : ""}+${task.xp} XP`, `Start, ${task.step === null ? "up to " : ""}+${task.xp} XP`) : tr("Kreni", "Start"),
    };
  }
  if (current) {
    return {
      label: quest?.completed ? tr("Današnji zadatak je završen. Ako želiš još:", "Today's quest is done. If you want more:") : tr("Sledeći korak", "Next step"),
      title: current.title, to: `/chapters/${encodeURIComponent(current.id)}`, action: tr("Nastavi učenje", "Keep learning"),
    };
  }
  return { label: tr("Sve je očišćeno", "Everything is cleared"), title: tr("Izaberi šta želiš da ponoviš", "Choose what to review"), to: "/map", action: tr("Otvori mapu", "Open the map") };
}
