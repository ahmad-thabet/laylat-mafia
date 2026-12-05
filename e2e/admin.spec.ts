import { expect, test, type Page } from "@playwright/test";

const SIZES = [
  { name: "1440", width: 1440, height: 900 },
  { name: "1024", width: 1024, height: 800 },
  { name: "390", width: 390, height: 844 },
];

async function seed(page: Page) {
  await page.request.post("/api/profile", { data: { name: "أحمد" } });
  await page.request.post("/api/games", { data: { storytellerName: "راوي", locale: "ar" } });
  const r = await page.request.post("/api/owner/login", { data: { password: "e2e-admin-pw" } });
  expect(r.status()).toBe(200);
}

for (const locale of ["en", "ar"] as const) {
  test(`admin shell in ${locale}: direction, columns, no overflow, screenshots at 3 widths`, async ({ page }) => {
    await seed(page);
    for (const s of SIZES) {
      await page.setViewportSize({ width: s.width, height: s.height });
      await page.goto(`/${locale}/admin`);
      const rtl = locale === "ar";
      await expect(page.locator("html")).toHaveAttribute("dir", rtl ? "rtl" : "ltr");
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByTestId("admin-shell")).toBeVisible();

      // go to Games section
      const navBtn = s.width < 768 ? page.locator("nav div button[aria-expanded]") : null;
      if (navBtn) await navBtn.click();
      await page.getByRole("button", { name: rtl ? "الألعاب" : "Games", exact: true }).click();
      await expect(page.locator("bdi[dir=ltr]:visible").first()).toBeVisible();

      // no horizontal body scroll
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${locale} ${s.name} overflow`).toBeLessThanOrEqual(0);

      if (s.width >= 768) {
        // nav sits at the inline start: left in English, right in Arabic
        const nav = await page.getByRole("navigation").first().boundingBox();
        const main = await page.getByRole("table").boundingBox();
        expect(nav && main).toBeTruthy();
        if (rtl) expect(nav!.x).toBeGreaterThan(main!.x);
        else expect(nav!.x).toBeLessThan(main!.x);
        // first column header is at the inline start
        const ths = await page.getByRole("columnheader").all();
        const first = await ths[0].boundingBox();
        const last = await ths[ths.length - 2].boundingBox();
        if (rtl) expect(first!.x).toBeGreaterThan(last!.x);
        else expect(first!.x).toBeLessThan(last!.x);
        // sticky header
        expect(await ths[0].evaluate((e) => getComputedStyle(e).position)).toBe("sticky");
        if (s.width >= 1024 && s.width < 1280) {
          const w = nav!.width;
          expect(w).toBeGreaterThan(200); // full side navigation at 1024
        }
      }
      // Latin digits only
      const text = await page.locator("main").innerText();
      expect(text).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/);
      await page.screenshot({ path: `test-results/admin-${locale}-${s.name}.png`, fullPage: false });
    }
  });
}
