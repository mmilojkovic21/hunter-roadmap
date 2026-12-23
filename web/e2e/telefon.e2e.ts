import { expect, test } from "./helpers";

// Telefon: sadržaj mora da počne na prvom ekranu (pre je bio ispod dugačkih spiskova regiona i koraka).
test.use({ viewport: { width: 390, height: 844 } });

test("telefon: poglavlja na mapi i lekcija počinju na prvom ekranu", async ({ page }) => {
  await page.goto("/map?r=0");
  await expect(page.getByRole("button", { name: /Kako radi računar/ })).toBeInViewport();

  await page.goto("/chapters/0.2");
  await expect(page.getByRole("tabpanel")).toBeInViewport({ ratio: 0.1 });

  // Traka koraka nema vidljive natpise, ali su tabovi i dalje imenovani i dovoljno visoki za prst.
  const deeper = page.getByRole("tab", { name: /Dublje/ });
  expect((await deeper.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await deeper.click();
  await expect(deeper).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".step-now")).toContainText("Dublje · 2 od");
});
