import { describe, expect, it } from "vitest";
import type { ChapterRef, DailyQuestTaskView, DailyQuestView } from "../api";
import { nextStep } from "./nextStep";

const task = (over: Partial<DailyQuestTaskView>): DailyQuestTaskView => ({
  chapterId: "6", chapterTitle: "LINQ", step: "Lesson", minutes: 20, xp: 50, done: false, review: false, arenaCards: null, ...over,
});
const quest = (...tasks: DailyQuestTaskView[]): DailyQuestView => ({
  day: "2026-12-23", tasks, doneCount: tasks.filter((t) => t.done).length, minutes: 60,
  completed: tasks.every((t) => t.done), rewardPoints: 1, penalty: false,
});
const chapter = { id: "7", title: "Izuzeci" } as ChapterRef;

describe("nextStep", () => {
  it("prvi nezavršen zadatak dana, sa XP-om na dugmetu", () => {
    const n = nextStep(quest(task({ done: true }), task({ step: "Deeper", xp: 30 })), chapter);
    expect(n).toMatchObject({ title: "Dublje: LINQ", to: "/chapters/6", action: "Kreni, +30 XP" });
    expect(n.label).toContain("2 od 2");
  });

  it("test vodi pravo na test, a arena na arenu", () => {
    expect(nextStep(quest(task({ step: "Test" })), null).to).toBe("/chapters/6/test");
    expect(nextStep(quest(task({ step: null, arenaCards: 8 })), null).to).toBe("/arena");
  });

  it("kazneno ponavljanje ima svoju oznaku", () => {
    expect(nextStep(quest(task({ step: "Test", review: true, xp: 0 })), null)).toMatchObject({ label: "Prvo kazneni zadatak", action: "Kreni" });
  });

  it("završen dan: poglavlje u toku", () => {
    expect(nextStep(quest(task({ done: true })), chapter)).toMatchObject({ title: "Izuzeci", to: "/chapters/7" });
  });

  it("sve očišćeno: mapa", () => expect(nextStep(null, null).to).toBe("/map"));
});
