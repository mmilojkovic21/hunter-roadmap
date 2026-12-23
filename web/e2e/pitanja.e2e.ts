import { expect, test } from "./helpers";

// Pitanje po pitanje i strana bez menija. Ne predaje test, pa ne menja napredak.
test("test: meni nestane, odgovor vodi na sledeće pitanje, a nazad čuva izbor", async ({ page }) => {
  await page.goto("/chapters/0.2/test");
  const card = page.locator(".q-card");
  await expect(card).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Glavni meni" })).toHaveCount(0);

  await card.getByRole("radio").nth(1).click();
  await expect(card.locator(".win-label")).toHaveText("Pitanje 2 / 5");
  await expect(page.getByText("Odgovoreno 1 od 5")).toBeVisible();
  await expect(page.getByRole("button", { name: "Predaj test" })).toHaveCount(0);

  await page.getByRole("button", { name: "← Prethodno" }).click();
  await expect(card.locator(".win-label")).toHaveText("Pitanje 1 / 5");
  await expect(card.getByRole("radio").nth(1)).toHaveAttribute("aria-checked", "true");

  await page.getByRole("link", { name: "Napusti dungeon" }).click();
  await expect(page.getByRole("navigation", { name: "Glavni meni" })).toBeVisible();
});
