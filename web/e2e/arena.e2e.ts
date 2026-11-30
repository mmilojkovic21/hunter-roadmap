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

test("STAR priča: nova, izmena i brisanje; kucanje „1” u polju ne ocenjuje karticu", async ({ page }) => {
  await page.goto("/arena");
  const stories = page.getByRole("region", { name: "STAR priče" });
  await stories.getByRole("button", { name: "Nova priča" }).click();
  await stories.getByLabel("Naslov").fill("Duplirani webhook-ovi");
  await stories.getByLabel(/Situacija/).fill("Prodavnica šalje isti događaj 1 ili više puta.");
  await stories.getByLabel(/Akcija/).fill("Obrada po razlici.");
  await expect(page.getByRole("region", { name: "Odgovor" })).toHaveCount(0);   // „1” i razmaci nisu bili prečice
  await stories.getByRole("button", { name: "Sačuvaj priču" }).click();

  const summary = stories.getByText("Duplirani webhook-ovi");
  await expect(summary).toBeVisible();
  await summary.click();
  await expect(stories).toContainText("Obrada po razlici.");

  await stories.getByRole("button", { name: "Izmeni" }).click();
  await stories.getByLabel(/Rezultat/).fill("Duplikati ne menjaju stanje.");
  await stories.getByRole("button", { name: "Sačuvaj priču" }).click();
  // Priča ostaje otvorena posle čuvanja (isti <details>), pa se otvara samo ako je zatvorena.
  const details = stories.locator("details").first();
  if (!(await details.evaluate((d) => (d as HTMLDetailsElement).open))) await stories.getByText("Duplirani webhook-ovi").click();
  await expect(stories).toContainText("Duplikati ne menjaju stanje.");

  await stories.getByRole("button", { name: "Obriši" }).click();
  await stories.getByRole("button", { name: "Potvrdi brisanje" }).click();
  await expect(stories).toContainText("Još nema priča.");
});
