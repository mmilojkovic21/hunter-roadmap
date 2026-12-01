import { createHash } from "node:crypto";
import pack from "../../packs/fullstack-dotnet/chapters.json" with { type: "json" };
import { clearChapterViaApi, expect, test } from "./helpers";

// Vojska senki (faza 3, stavka 12). Fajl se izvršava posle tok-igre (abecedno), jer čišćenje poglavlja dodaje XP.

/** Ključ kartice kao na serveru (ReviewRules.CardKey): poglavlje + prvih 12 heks znakova SHA-256 pitanja. */
const cardKey = (chapterId: string, q: string) =>
  `${chapterId}:${createHash("sha256").update(q.split(/\s+/).filter(Boolean).join(" ")).digest("hex").slice(0, 12)}`;

test("vojska senki: savladano poglavlje se izvlači kao senka (vojnik, 100%)", async ({ page, request }) => {
  // Poglavlje iz poslednjeg regiona, da ne dira današnji dnevni zadatak (on ide redom mape).
  const map = await (await request.get("/api/map")).json();
  const last = map.regions[map.regions.length - 1];
  const chapterId: string = last.levels[0].chapters[0].id;
  const chapter = (pack as { id: string; cards: { q: string }[] }[]).find((c) => c.id === chapterId)!;

  await clearChapterViaApi(request, chapterId);
  for (const card of chapter.cards) {
    const res = await request.post(`/api/arena/cards/${encodeURIComponent(cardKey(chapterId, card.q))}/rate`, { data: { rating: "Knew" } });
    expect(res.ok(), `kartica: ${card.q}`).toBeTruthy();
  }

  await page.goto("/shadows");
  await expect(page.getByRole("heading", { name: "Vojska senki" })).toBeVisible();
  const candidate = page.locator(".shadow-candidates li.ready").filter({ hasText: `${chapterId} ·` });
  await expect(candidate).toContainText("Test 100% ✓");
  await candidate.getByRole("button", { name: "Izvuci senku" }).click();

  const shadow = page.locator(".shadow-card").first();
  await expect(shadow).toContainText("Vojnik");
  await expect(shadow.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  // Animacija pojave: dim i silueta na novoj senci, poruka sistema u uglu.
  await expect(shadow.locator(".shadow-smoke")).toBeAttached();
  await expect(page.locator(".toasts")).toContainText("[ SISTEM ] Senka izvučena");
  await expect(page.locator(".arena-count").first()).toContainText("1");
});
