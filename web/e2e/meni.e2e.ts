import { expect, test } from "./helpers";

// Glavni meni (artifact „Predlozi menija” · Finalno): web ima stakleni dok i sistemski prozor (S),
// telefon donju traku, list „Više” i ostrvo koje otvara isti sistemski prozor.
test.describe("glavni meni", () => {
  test("web: dok vodi na stranu, S otvara sistemski prozor, pločica vodi dalje", async ({ page }) => {
    await page.goto("/");
    const dock = page.getByRole("navigation", { name: "Glavni meni" });
    await expect(dock.getByRole("link")).toHaveCount(8);

    await dock.getByRole("link", { name: "Mapa veština" }).click();
    await expect(page).toHaveURL(/\/map$/);
    await expect(page.getByRole("heading", { name: "Mapa veština" })).toBeVisible();
    await expect(dock.getByRole("link", { name: "Mapa veština" })).toHaveAttribute("aria-current", "page");

    const sys = page.getByRole("dialog", { name: "Sistemski prozor" });
    await page.keyboard.press("s");
    await expect(sys).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sys).toBeHidden();

    await page.getByRole("button", { name: /SISTEM/ }).click();
    await sys.getByRole("link", { name: /^Intervju arena/ }).click();
    await expect(page).toHaveURL(/\/arena$/);
    await expect(sys).toBeHidden();
    await expect(page.getByRole("heading", { name: "Intervju arena" })).toBeVisible();
  });

  test("telefon: donja traka, „Više” i ostrvo", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Glavni meni" });
    await expect(tabs.getByRole("link")).toHaveCount(4);   // dok je skriven, vidi se samo donja traka

    await tabs.getByRole("button", { name: /^Više/ }).click();
    const more = page.getByRole("dialog", { name: "Više" });
    await more.getByRole("link", { name: /^Inventar/ }).click();
    await expect(page).toHaveURL(/\/inventory$/);
    await expect(more).toBeHidden();

    await page.getByRole("button", { name: /^Sistemski prozor: Inventar/ }).click();
    await expect(page.getByRole("dialog", { name: "Sistemski prozor" })).toBeVisible();
  });
});
