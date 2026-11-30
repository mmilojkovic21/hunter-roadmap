import { expect, test } from "./helpers";

// Intervju arena (faza 3, stavka 6): kartica, Space otkriva odgovor, 3 = „Znao sam” (7 dana), filter po oblasti.
test("arena: Space otkriva odgovor, 3 ocenjuje karticu i dolazi sledeća", async ({ page }) => {
  await page.goto("/arena");
  await expect(page.getByRole("heading", { name: "Intervju arena" })).toBeVisible();
  const head = page.locator(".arena-head");
  await expect(head).toContainText("Ocenjeno danas0");

  const question = page.locator(".arena-question");
  const first = await question.innerText();
  await expect(page.getByRole("region", { name: "Odgovor" })).toHaveCount(0);

  await page.locator("main").focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("region", { name: "Odgovor" })).toBeVisible();

  await page.keyboard.press("3");
  await expect(page.getByRole("status").filter({ hasText: "Kartica se vraća za 7 dana." })).toBeVisible();
  await expect(head).toContainText("Ocenjeno danas1");
  await expect(question).not.toHaveText(first);
  await expect(page.getByRole("region", { name: "Odgovor" })).toHaveCount(0);

  // Dugmad rade i mišem: otkrij, pa „Nisam znao” vraća karticu sutra.
  await page.getByRole("button", { name: /Otkrij odgovor/ }).click();
  await page.getByRole("button", { name: /Nisam znao/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Kartica se vraća sutra." })).toBeVisible();
});

test("arena: filter po oblasti i trake spremnosti", async ({ page }) => {
  await page.goto("/arena");
  const filter = page.getByRole("group", { name: "Oblast" });
  await expect(filter.getByRole("button", { name: "Sve" })).toHaveAttribute("aria-pressed", "true");

  const second = filter.getByRole("button").nth(2);
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-valuemin", "0");
});
