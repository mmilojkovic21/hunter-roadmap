import { describe, expect, it } from "vitest";
import type { DailyQuestView } from "../api";
import { MENU, isPenaltyActive, menuBadge, menuIndex, menuLabel, navDirection, newItemCount, pageTitle, swipeTarget, type MenuCounts } from "./menu";

const none: MenuCounts = { quest: null, penalty: false, arenaQueue: 0, shadowsReady: 0, newItems: 0 };

const quest = (tasks: { review: boolean; done: boolean }[]) => ({
  tasks: tasks.map((t) => ({ chapterId: "1", chapterTitle: "x", step: null, minutes: 5, xp: 10, arenaCards: null, ...t })),
}) as unknown as DailyQuestView;

describe("menuIndex i pageTitle", () => {
  it("poglavlje, test i boss pripadaju mapi", () => {
    expect(menuIndex("/")).toBe(0);
    expect(menuIndex("/map")).toBe(1);
    expect(menuIndex("/chapters/0.1")).toBe(1);
    expect(menuIndex("/boss/0")).toBe(1);
    expect(menuIndex("/settings")).toBe(7);
    expect(menuIndex("/nepoznato")).toBe(-1);
  });

  it("naslov u ostrvu razlikuje poglavlje i test", () => {
    expect(pageTitle("/arena")).toBe("Intervju arena");
    expect(pageTitle("/chapters/0.1")).toBe("Poglavlje");
    expect(pageTitle("/chapters/0.1/test")).toBe("Dungeon test");
    expect(pageTitle("/boss/0")).toBe("Boss gate");
  });
});

describe("navDirection", () => {
  it("napred i nazad po redosledu menija", () => {
    expect(navDirection("/", "/arena")).toBe("next");
    expect(navDirection("/settings", "/map")).toBe("prev");
  });
  it("ista strana ili nepoznata putanja nema smer", () => {
    expect(navDirection("/map", "/chapters/0.1")).toBeNull();
    expect(navDirection("/x", "/map")).toBeNull();
  });
});

describe("swipeTarget", () => {
  it("levo vodi na sledeću stranu donje trake, desno na prethodnu", () => {
    expect(swipeTarget("/map", -80, 5)).toBe("/arena");
    expect(swipeTarget("/map", 80, 5)).toBe("/");
  });
  it("kratak ili pretežno uspravan pokret je skrolovanje", () => {
    expect(swipeTarget("/map", -40, 0)).toBeNull();
    expect(swipeTarget("/map", -80, 70)).toBeNull();
  });
  it("na ivicama i van donje trake nema prelaza", () => {
    expect(swipeTarget("/", 80, 0)).toBeNull();
    expect(swipeTarget("/simulation", -80, 0)).toBeNull();
    expect(swipeTarget("/inventory", -80, 0)).toBeNull();
  });
});

describe("isPenaltyActive", () => {
  it("aktivna dok neko ponavljanje nije završeno", () => {
    expect(isPenaltyActive(quest([{ review: true, done: false }, { review: false, done: true }]))).toBe(true);
    expect(isPenaltyActive(quest([{ review: true, done: true }, { review: false, done: false }]))).toBe(false);
    expect(isPenaltyActive(null)).toBe(false);
  });
});

describe("newItemCount", () => {
  it("broji osvojene predmete kojih nema u viđenima", () => {
    expect(newItemCount(["a", "b", "c"], ["a"])).toBe(2);
  });
  it("bez zapisa (inventar nikad otvoren) nema značke", () => {
    expect(newItemCount(["a"], null)).toBe(0);
  });
});

describe("menuBadge", () => {
  it("status: kazna ima prednost nad dnevnim zadatkom", () => {
    expect(menuBadge("/", { ...none, quest: { done: 3, total: 5 } })).toEqual({ text: "3/5", tone: "ghost", label: "dnevni zadatak 3 od 5" });
    expect(menuBadge("/", { ...none, quest: { done: 3, total: 5 }, penalty: true })?.tone).toBe("red");
  });
  it("arena sa srpskom množinom", () => {
    expect(menuBadge("/arena", { ...none, arenaQueue: 1 })?.label).toBe("1 kartica na redu");
    expect(menuBadge("/arena", { ...none, arenaQueue: 3 })?.label).toBe("3 kartice na redu");
    expect(menuBadge("/arena", { ...none, arenaQueue: 12 })?.label).toBe("12 kartica na redu");
    expect(menuBadge("/arena", none)).toBeNull();
  });
  it("senke, inventar, a ostale strane bez značke", () => {
    expect(menuBadge("/shadows", { ...none, shadowsReady: 2 })?.text).toBe("2");
    expect(menuBadge("/inventory", { ...none, newItems: 1 })).toEqual({ text: "•", tone: "gold", label: "nov predmet" });
    expect(menuBadge("/library", { ...none, arenaQueue: 5 })).toBeNull();
  });
  it("ime linka uključuje značku", () => {
    expect(menuLabel(MENU[2], menuBadge("/arena", { ...none, arenaQueue: 14 }))).toBe("Intervju arena, 14 kartica na redu");
    expect(menuLabel(MENU[6], null)).toBe("Biblioteka");
  });
});
