import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import pack from "../../packs/fullstack-dotnet/chapters.json" with { type: "json" };
import { splitInlineCode } from "../src/lib/inlineCode";

// Pomoćne funkcije za E2E testove. Tačne odgovore API namerno ne šalje pre predaje, pa ih test
// čita iz samog paketa (isti fajl koji API uvozi), kao što bi ih znao korisnik koji je naučio lekciju.

/** Nalog za E2E. Prvi nalog na svežoj instanci (tools/e2e.sh), pa postaje Admin. */
export const E2E_EMAIL = "lovac@hunter.test";
export const E2E_PASSWORD = "lozinka-za-e2e";

/**
 * Prijava kroz API: kolačić ostaje u kontekstu pregledača, pa stranica i `request` rade kao prijavljen korisnik.
 * Registracija vraća 400 kad nalog već postoji (prethodni test), što je u redu.
 */
export async function signIn(request: APIRequestContext, email = E2E_EMAIL) {
  await request.post("/api/auth/register", { data: { email, password: E2E_PASSWORD } });
  const login = await request.post("/api/auth/login?useCookies=true", { data: { email, password: E2E_PASSWORD } });
  expect(login.ok(), "prijava E2E naloga").toBeTruthy();
  expect((await request.get("/api/auth/me")).ok()).toBeTruthy();
}

/**
 * `test` za sve E2E testove osim boot-a i naloga: prijavi E2E nalog, a pre svakog učitavanja upiše da je današnji
 * pun boot već prikazan, pa ide kratka verzija (~0,8 s) umesto 4 s. Boot ima svoje testove.
 * `request` je zamenjen API kontekstom pregledača, da deli kolačić prijave sa stranicom.
 */
export const test = base.extend<{ shortBoot: void; signedIn: void }>({
  request: async ({ context }, use) => {
    await use(context.request);
  },
  signedIn: [
    async ({ context }, use) => {
      await signIn(context.request);
      await use();
    },
    { auto: true },
  ],
  shortBoot: [
    async ({ page }, use) => {
      await page.addInitScript(() => {
        const d = new Date();
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        localStorage.setItem("hunter.boot.lastFull", JSON.stringify(today));
      });
      await use();
    },
    { auto: true },
  ],
});
export { expect };

interface PackQuestion { text: string; code: string | null; options: string[]; correct: number }
interface PackChapter { id: string; test: PackQuestion[] }

const chapters = pack as PackChapter[];

// Pitanje se prepoznaje po tekstu I kodu: više pitanja ima isti tekst („Šta ispisuje kod?”) sa drugim kodom.
const key = (text: string, code: string | null) => `${plain(text)}\n${(code ?? "").trim()}`;
// Inline kod (`...`) se na ekranu prikazuje kao <code>, bez backtick-ova (InlineText),
// pa se tekst iz paketa poredi bez njih, isto kao splitInlineCode.
const plain = (s: string) => splitInlineCode(s).map((p) => p.text).join("").trim();
const correctOption = new Map(
  chapters.flatMap((c) => c.test.map((q) => [key(q.text, q.code), plain(q.options[q.correct])] as const)),
);

export const correctAnswers = (chapterId: string) =>
  chapters.find((c) => c.id === chapterId)!.test.map((q) => q.correct);

/** Na stranici testa (poglavlje ili boss) odgovori tačno na sva pitanja; idu jedno po jedno (QuestionRun). */
export async function answerAllCorrectly(page: Page) {
  // Pitanja stižu sa servera (boss ih bira tek na klik), pa se prvo sačeka prvo.
  const card = page.locator(".q-card");
  await expect(card).toBeVisible();
  const label = card.locator(".win-label");
  const count = Number((await label.textContent())!.split("/")[1]);
  for (let i = 1; i <= count; i++) {
    await expect(label).toHaveText(`Pitanje ${i} / ${count}`);
    const text = await card.locator("h2").innerText();
    const code = (await card.locator("pre").count()) > 0 ? await card.locator("pre").innerText() : null;
    const option = correctOption.get(key(text, code));
    expect(option, `tačan odgovor za: ${text}`).toBeDefined();
    // Opcije su izmešane; poredi se samo tekst opcije (drugi span), ne slovo-oznaka (span.key),
    // jer opcija može da glasi baš „B”, pa bi pretraga po tekstu pogodila i oznaku.
    const buttons = card.locator("button.option");
    const texts = await buttons.evaluateAll((els) =>
      els.map((el) => el.querySelector("span:not(.key)")?.textContent?.trim() ?? ""));
    const index = texts.indexOf(option!);
    expect(index, `opcija „${option}” u pitanju: ${text}`).toBeGreaterThanOrEqual(0);
    await buttons.nth(index).click();
  }
}

/** Očisti poglavlje kroz API (svi koraci + položen test), za pripremu stanja bez klikanja. */
export async function clearChapterViaApi(request: APIRequestContext, chapterId: string) {
  const chapter = await (await request.get(`/api/chapters/${chapterId}`)).json();
  for (const step of chapter.steps as string[]) {
    if (chapter.completed.includes(step)) continue;
    const res = step === "Test"
      ? await request.post(`/api/chapters/${chapterId}/test`, { data: { answers: correctAnswers(chapterId) } })
      : await request.post(`/api/chapters/${chapterId}/steps/${step}`);
    expect(res.ok(), `${chapterId}/${step}`).toBeTruthy();
  }
}

/** Završi zadatak arene u današnjem dnevnom zadatku kroz API: oceni onoliko kartica iz reda koliko zadatak traži. */
export async function finishArenaTask(request: APIRequestContext) {
  const status = await (await request.get("/api/status")).json();
  const task = status.dailyQuest?.tasks.find((t: { arenaCards: number | null }) => t.arenaCards !== null);
  if (!task || task.done) return;
  const arena = await (await request.get("/api/arena")).json();
  for (const card of arena.queue.slice(0, task.arenaCards)) {
    const res = await request.post(`/api/arena/cards/${encodeURIComponent(card.key)}/rate`, { data: { rating: "Knew" } });
    expect(res.ok()).toBeTruthy();
  }
}

/** Uključi/isključi „Smanji animacije” kroz API (PUT traži ceo objekat podešavanja). */
export async function setReduceMotion(request: APIRequestContext, on: boolean) {
  const settings = await (await request.get("/api/settings")).json();
  const res = await request.put("/api/settings", { data: { ...settings, reduceMotion: on } });
  expect(res.ok()).toBeTruthy();
}
