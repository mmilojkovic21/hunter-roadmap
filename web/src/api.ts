// Tipovi prate ugovor iz api/src/Hunter.Api/Contracts.cs (vodič, pogl. 28: ugovor sa API-jem).

import { LANG_TAG } from "./lib/i18n";

export type Step = "Lesson" | "Deeper" | "Exercise" | "Test";
export type ChapterStatus = "New" | "InProgress" | "Done";

export interface PackSummary {
  id: string; title: string; description: string; language: string; version: string;
  author: string | null; chapterCount: number; regionCount: number; isActive: boolean; importedAt: string;
}
export interface LevelInfo { level: number; xpIntoLevel: number; xpForNextLevel: number; totalXp: number; percent: number }
/** percent = očišćena poglavlja; value = percent + bonus od dodeljenih poena (najviše 100). */
export interface StatView { key: string; name: string; color: string; percent: number; done: number; total: number; points: number; value: number }
export interface ChapterRef {
  id: string; title: string; subtitle: string | null; regionCode: string; level: string; status: ChapterStatus;
  stepsDone: number; stepsTotal: number; external: boolean; hasTest: boolean; minutes: number;
}
/** step je null za zadatak arene „Ponovi N kartica” (arenaCards = N). */
export interface DailyQuestTaskView { chapterId: string; chapterTitle: string; step: Step | null; minutes: number; xp: number; done: boolean; review: boolean; arenaCards: number | null }
export interface DailyQuestView { day: string; tasks: DailyQuestTaskView[]; doneCount: number; minutes: number; completed: boolean; rewardPoints: number; penalty: boolean }
export interface WeakPointView { chapterId: string; chapterTitle: string; question: string }
export interface ActivityDay { day: string; xp: number }
export interface StatusView {
  pack: PackSummary; level: LevelInfo; rank: string; nextRank: string | null; nextRankAtPct: number;
  completionPct: number; doneChapters: number; totalChapters: number; streak: number; todayXp: number;
  dailyGoalMinutes: number; stats: StatView[]; freePoints: number; current: ChapterRef | null; currentLevel: ChapterRef[];
  currentRegionTitle: string | null; dailyQuest: DailyQuestView | null; weakPoints: WeakPointView[]; activity: ActivityDay[];
  /** Naziv izabrane titule iz inventara. */
  activeTitle: string | null;
}
export type BossState = "Locked" | "Ready" | "Cleared";
export interface LevelView { name: string; chapters: ChapterRef[] }
export interface RegionView {
  code: string; title: string; stat: string; statColor: string; percent: number; levels: LevelView[];
  boss: BossState; bossQuestions: number; rank: string;
}
export interface MapView { packId: string; packTitle: string; regions: RegionView[]; bossPassPct: number; bossXp: number }
export interface PublicQuestion { text: string; code: string | null; options: string[] }
export interface ChapterView {
  id: string; title: string; subtitle: string | null; minutes: number; externalRef: string | null;
  intro: string | null; lessonMarkdown: string | null; deeperMarkdown: string | null;
  exercise: { steps: string[]; done: string } | null; cards: { q: string; a: string }[];
  test: PublicQuestion[]; sources: { title: string; url: string }[];
  steps: Step[]; completed: Step[]; status: ChapterStatus; bestPercent: number | null; passPct: number;
  regionTitle: string; level: string; prevId: string | null; nextId: string | null;
  /** XP po koraku, istim redom kao `steps`. */
  stepXp: number[];
  /** Zadaci na tabli (BoardTaskDef): vežba sa rešenjem, ne ocenjuje se. */
  boardTasks: BoardTask[];
  /** Jezik sadržaja paketa (npr. "sr-Latn"); interfejs može biti na drugom. */
  language: string;
}
export interface BoardTask { title: string; kind: string; prompt: string; solution: string; why: string }
export interface XpResult { xpAwarded: number; level: LevelInfo; levelUp: boolean; questCompleted: boolean }
export interface QuestionResult { index: number; chosen: number; correct: number; isCorrect: boolean; why: string }
export interface TestResultView {
  grade: { correctCount: number; total: number; percent: number; passed: boolean; questions: QuestionResult[] };
  xp: XpResult; firstPass: boolean;
}
export interface AllocatePointResult { freePoints: number; stat: StatView }
/** Preskočen kazneni zadatak: niz pre prekida i da li je time završen dnevni zadatak. */
export interface PenaltySkipResult { streakBefore: number; questCompleted: boolean }
export interface BossView { attemptId: number; regionCode: string; regionTitle: string; passPct: number; xpReward: number; questions: PublicQuestion[] }
export interface BossResultView { grade: TestResultView["grade"]; xp: XpResult; firstClear: boolean }
export interface Settings { activePackId: string | null; theme: Theme; glow: boolean; reduceMotion: boolean; dailyGoalMinutes: number; penaltyEnabled: boolean; scanLines: boolean }
export type Theme = "sistem" | "monarh" | "crveni" | "zlatni";

// ---------- Intervju arena (Contracts.cs: ArenaView, RateCardResult) ----------
export type CardRating = "Forgot" | "Partial" | "Knew";
/** Kartica u današnjem redu; intervalDays je null za novu karticu. */
export interface ArenaCard { key: string; chapterId: string; chapterTitle: string; area: string; question: string; answer: string; isNew: boolean; intervalDays: number | null }
/** Spremnost oblasti: udeo kartica na intervalu od bar 7 dana. */
export interface ArenaArea { key: string; name: string; color: string; cards: number; ready: number; readinessPercent: number; dueToday: number }
export interface ArenaView { area: string | null; queue: ArenaCard[]; dueCount: number; newCount: number; ratedToday: number; areas: ArenaArea[] }
export interface RateCardResult { key: string; intervalDays: number; dueOn: string; xp: XpResult; shadowDissolved: boolean }

// ---------- STAR priče (Contracts.cs: StarStoryView, SaveStarStoryRequest) ----------
export interface StarStory { id: number; title: string; situation: string; task: string; action: string; result: string; updatedAt: string }
export type StarStoryInput = Pick<StarStory, "title" | "situation" | "task" | "action" | "result">;

// ---------- Simulacija intervjua (Contracts.cs: SimulationView, SimulationReport) ----------
export interface SimulationCard { key: string; area: string; areaName: string; chapterId: string; question: string; answer: string }
export interface SimulationView { id: number; startedAt: string; endsAt: string; cards: SimulationCard[]; board: BoardTask | null; story: StarStory | null }
export interface SimulationArea { key: string; name: string; cards: number; percent: number }
export interface SimulationReport {
  id: number; startedAt: string; finishedAt: string; minutes: number; overall: number;
  areas: SimulationArea[]; board: CardRating | null; story: CardRating | null;
}

// ---------- Inventar (Contracts.cs: InventoryView) ----------
export type ItemKind = "title" | "badge" | "item";
export type Rarity = "common" | "rare" | "epic" | "legendary";
export interface InventoryItem {
  key: string; kind: ItemKind; name: string; rarity: Rarity; description: string; howToGet: string;
  owned: boolean; count: number; active: boolean; action: "equip" | "unequip" | "use" | null;
}
export interface InventoryView { items: InventoryItem[]; activeTitle: string | null; nextPointValue: number }

// ---------- Vojska senki (Contracts.cs: ShadowArmyView) ----------
export type ShadowRank = "Soldier" | "Knight" | "EliteKnight" | "Commander";
export interface Shadow { chapterId: string; title: string; rank: ShadowRank; strength: number; weak: boolean; cards: number; dueToday: number; extractedOn: string }
export interface ShadowCandidate { chapterId: string; title: string; bestPercent: number | null; exerciseDone: boolean; cardsReady: number; cards: number; ready: boolean }
export interface ShadowArmy { shadows: Shadow[]; candidates: ShadowCandidate[]; averageStrength: number; shadowCardsToday: number }

/** Prijavljeni korisnik (MeView); isAdmin dozvoljava upload paketa. */
export interface Me { email: string; isAdmin: boolean }
export interface AntiforgeryView { token: string }

/**
 * Greška API-ja. `codes` su ključevi iz ValidationProblem (Identity: DuplicateUserName, PasswordTooShort...)
 * ili `detail` iz ProblemDetails (prijava: Failed, LockedOut), da UI prikaže poruku na svom jeziku.
 */
export class ApiError extends Error {
  constructor(public status: number, message: string, public codes: string[] = []) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Server na jeziku interfejsa vraća nazive (poglavlja, regioni, predmeti) i poruke o greškama.
  const headers = new Headers(init?.headers);
  headers.set("Accept-Language", LANG_TAG);
  const res = await fetch(`/api${path}`, { ...init, headers });
  const text = await res.text();
  if (!res.ok) {
    let message = res.statusText;
    let codes: string[] = [];
    try {
      const body = JSON.parse(text);
      // ValidationProblem iz API-ja: { errors: { pack: ["...", "..."] } }
      message = body.errors ? Object.values(body.errors).flat().join("\n") : (body.detail ?? body.title ?? text);
      codes = body.errors ? Object.keys(body.errors) : body.detail ? [body.detail] : [];
    } catch {
      if (text) message = text;
    }
    throw new ApiError(res.status, message, codes);
  }
  // Prijava, registracija i 204 vraćaju prazno telo.
  return (text ? JSON.parse(text) : undefined) as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

export const api = {
  status: () => request<StatusView>("/status"),
  map: () => request<MapView>("/map"),
  chapter: (id: string) => request<ChapterView>(`/chapters/${encodeURIComponent(id)}`),
  completeStep: (id: string, step: Step) => request<XpResult>(`/chapters/${encodeURIComponent(id)}/steps/${step}`, { method: "POST" }),
  submitTest: (id: string, answers: number[]) => request<TestResultView>(`/chapters/${encodeURIComponent(id)}/test`, json("POST", { answers })),
  packs: () => request<PackSummary[]>("/packs"),
  uploadPack: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    // Upload je forma sa kolačićem prijave, pa traži antiforgery token (CSRF, vodič pogl. 15).
    const { token } = await request<AntiforgeryView>("/auth/antiforgery");
    return request<PackSummary>("/packs", { method: "POST", body: form, headers: { "X-XSRF-TOKEN": token } });
  },
  activatePack: (id: string) => request<void>(`/packs/${encodeURIComponent(id)}/activate`, { method: "POST" }),
  skipPenalty: () => request<PenaltySkipResult>("/penalty/skip", { method: "POST" }),
  allocatePoint: (statKey: string) => request<AllocatePointResult>(`/stats/${encodeURIComponent(statKey)}/points`, { method: "POST" }),
  startBoss: (regionCode: string) => request<BossView>(`/regions/${encodeURIComponent(regionCode)}/boss`, { method: "POST" }),
  submitBoss: (attemptId: number, answers: number[]) => request<BossResultView>(`/boss/${attemptId}`, json("POST", { answers })),
  settings: () => request<Settings>("/settings"),
  saveSettings: (s: Settings) => request<Settings>("/settings", json("PUT", s)),
  arena: (area: string | null) => request<ArenaView>(area ? `/arena?area=${encodeURIComponent(area)}` : "/arena"),
  rateCard: (key: string, rating: CardRating) =>
    request<RateCardResult>(`/arena/cards/${encodeURIComponent(key)}/rate`, json("POST", { rating })),
  startSimulation: () => request<SimulationView>("/simulations", { method: "POST" }),
  finishSimulation: (id: number, cards: CardRating[], board: CardRating | null, story: CardRating | null) =>
    request<SimulationReport>(`/simulations/${id}/finish`, json("POST", { cards, board, story })),
  simulations: () => request<SimulationReport[]>("/simulations"),
  shadows: () => request<ShadowArmy>("/shadows"),
  extractShadow: (chapterId: string) => request<Shadow>(`/shadows/${encodeURIComponent(chapterId)}/extract`, { method: "POST" }),
  inventory: () => request<InventoryView>("/inventory"),
  equipTitle: (key: string | null) => request<void>("/inventory/title", json("PUT", { key })),
  useFocusStone: () => request<void>("/inventory/focus-stone", { method: "POST" }),
  postponePenalty: () => request<PenaltySkipResult>("/penalty/postpone", { method: "POST" }),
  stories: () => request<StarStory[]>("/stories"),
  createStory: (s: StarStoryInput) => request<StarStory>("/stories", json("POST", s)),
  updateStory: (id: number, s: StarStoryInput) => request<StarStory>(`/stories/${id}`, json("PUT", s)),
  deleteStory: (id: number) => request<void>(`/stories/${id}`, { method: "DELETE" }),
  // Nalozi: Identity API na /api/auth; useCookies=true postavlja HttpOnly kolačić umesto tokena u odgovoru.
  me: () => request<Me>("/auth/me"),
  login: (email: string, password: string) => request<void>("/auth/login?useCookies=true", json("POST", { email, password })),
  register: (email: string, password: string) => request<void>("/auth/register", json("POST", { email, password })),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
};

export const isUnauthorized = (e: unknown) => e instanceof ApiError && e.status === 401;
