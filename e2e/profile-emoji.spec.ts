import { expect, test, type Page } from "@playwright/test";

async function withProfile(page: Page, locale: string): Promise<void> {
  await page.goto(`/${locale}/profile`);
  // The profile-create rate limit (20 per minute per IP) can be hit by earlier specs: retry until the window rolls over.
  let tok = "";
  for (let i = 0; i < 8 && !tok; i++) {
    tok = await page.evaluate(async () => {
      const r = await fetch("/api/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Emoji Tester" }),
      });
      return r.ok ? ((await r.json()).profileToken as string) : "";
    });
    if (!tok) await page.waitForTimeout(10_000);
  }
  await page.evaluate((t) => localStorage.setItem("mafia:profile", t), tok);
  await page.reload();
  await expect(page.getByRole("group", { name: locale === "ar" ? "وجوه" : "Faces" })).toBeVisible();
}

test("pick a curated emoji, then a custom one, with inline errors in both languages", async ({ page }) => {
  await withProfile(page, "en");
  // Curated pick saves immediately
  await page.getByRole("button", { name: "🦊" }).click();
  await expect(page.getByRole("button", { name: "🦊" })).toHaveAttribute("aria-pressed", "true");

  // Custom: bad input shows the inline error and no save
  await page.getByRole("button", { name: "Other emoji" }).click();
  const field = page.locator("input.emoji-font");
  await field.fill("😀😀");
  await expect(page.getByRole("alert").first()).toContainText("Use exactly one emoji");
  await expect(page.getByRole("button", { name: "Use this emoji" })).toBeDisabled();

  // Valid ZWJ sequence: preview shows it, then save
  await field.fill("👨‍👩‍👧‍👦");
  await expect(page.getByRole("button", { name: "Use this emoji" })).toBeEnabled();
  await page.getByRole("button", { name: "Use this emoji" }).click();
  await expect(page.locator("main")).toContainText("👨‍👩‍👧‍👦");

  // Newer emoji warns about old phones
  await page.getByRole("button", { name: "Other emoji" }).click();
  await page.locator("input.emoji-font").fill("🫠");
  await expect(page.getByText("May not appear on older phones")).toBeVisible();

  // Arabic: same flow, Arabic error
  await withProfile(page, "ar");
  await page.getByRole("button", { name: "رمز آخر" }).click();
  await page.locator("input.emoji-font").fill("x");
  await expect(page.getByRole("alert").first()).toContainText("هذا ليس رمزاً تعبيرياً");
});
