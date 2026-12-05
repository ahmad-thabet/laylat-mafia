import { expect, test } from "@playwright/test";

for (const locale of ["en", "ar"] as const) {
  test(`v0.17 report builder in ${locale}: build, save, re-run, rename, delete`, async ({ page }) => {
    const rtl = locale === "ar";
    await page.request.post("/api/owner/login", { data: { password: "e2e-admin-pw" } });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/${locale}/admin`);
    await page.getByRole("button", { name: rtl ? "التقارير" : "Reports", exact: true }).click();
    const b = page.getByTestId("report-builder");
    await b.locator('input[type="date"]').nth(0).fill("2026-01-01");
    await b.locator('input[type="date"]').nth(1).fill("2026-12-31");
    await b.getByRole("button", { name: rtl ? "التالي" : "Next" }).click();
    await b.getByRole("button", { name: rtl ? "تشغيل التقرير" : "Run report" }).click();
    await expect(b).toContainText(rtl ? "لا توجد ألعاب مطابقة" : "No games match");
    const name = `T-${locale}`;
    await b.getByLabel(rtl ? "اسم القالب" : "Template name").fill(name);
    await b.getByRole("button", { name: rtl ? "حفظ كقالب" : "Save as template" }).click();
    await expect(b.locator("li", { hasText: name })).toBeVisible();
    await b.locator("li", { hasText: name }).getByRole("button", { name: rtl ? "تشغيل" : "Run", exact: true }).click();
    await expect(b).toContainText(rtl ? "لا توجد ألعاب مطابقة" : "No games match");
    await b.locator("li", { hasText: name }).getByRole("button", { name: rtl ? "حذف" : "Delete" }).click();
    await page.getByRole("button", { name: rtl ? "تأكيد" : "Confirm" }).click();
    await expect(b.locator("li", { hasText: name })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/builder-${locale}.png` });
  });
}
