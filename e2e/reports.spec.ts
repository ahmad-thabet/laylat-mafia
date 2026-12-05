import { expect, test } from "@playwright/test";

const SIZES = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
];

for (const locale of ["en", "ar"] as const) {
  test(`v0.16 reports in ${locale}: game and player report panels`, async ({ page }) => {
    const rtl = locale === "ar";
    for (let i = 0; i < 8; i++) {
      // Retry past the profile-create rate limit (earlier specs may have used the window).
      if ((await page.request.post("/api/profile", { data: { name: "Report Pat" } })).ok()) break;
      await page.waitForTimeout(10_000);
    }
    await page.request.post("/api/games", { data: { storytellerName: "Host", locale } });
    expect((await page.request.post("/api/owner/login", { data: { password: "e2e-admin-pw" } })).status()).toBe(200);

    for (const s of SIZES) {
      await page.setViewportSize({ width: s.width, height: s.height });
      await page.goto(`/${locale}/admin`);
      const menu = s.width < 768 ? page.locator("nav div button[aria-expanded]") : null;

      // Game report
      if (menu) await menu.click();
      await page.getByRole("button", { name: rtl ? "الألعاب" : "Games", exact: true }).click();
      await page.getByRole("button", { name: rtl ? "التقرير" : "Report", exact: true }).first().click();
      const panel = page.getByTestId("admin-game-report");
      await expect(panel).toBeVisible();
      await expect(panel.locator("bdi[dir=ltr]").first()).toBeVisible();
      expect(await panel.innerText()).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/report-game-${locale}-${s.name}.png` });
      await panel.getByRole("button", { name: rtl ? "إغلاق" : "Close" }).click();

      // Player report (no logged games yet: empty state)
      if (menu) await menu.click();
      await page.getByRole("button", { name: rtl ? "اللاعبون" : "Players", exact: true }).click();
      await page.locator("li, tr", { hasText: "Report Pat" }).locator("button:visible", { hasText: rtl ? "فتح" : "Open" }).first().click();
      const pr = page.getByTestId("player-report");
      await expect(pr).toBeVisible();
      await expect(pr).toContainText(rtl ? "لا توجد ألعاب مطابقة" : "No games match");
      await page.screenshot({ path: `test-results/report-player-${locale}-${s.name}.png` });
      await page.getByTestId("admin-panel").getByRole("button").first().click();
      await expect(page.getByTestId("admin-panel")).toHaveCount(0);
    }
  });
}
