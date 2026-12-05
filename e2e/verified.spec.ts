import { expect as baseExpect, test } from "@playwright/test";

// The first requests after a cold start can be slow (in-memory database setup).
const expect = baseExpect.configure({ timeout: 15_000 });

for (const locale of ["en", "ar"] as const) {
  test(`v0.18 verified badge in ${locale}: admin verifies and unverifies, member sees it, rename drops it`, async ({ page }) => {
    const rtl = locale === "ar";
    const name = `Vera ${locale}`;
    // Create the profile through the API, retrying past the profile-create rate limit.
    let token = "";
    for (let i = 0; i < 8 && !token; i++) {
      const r = await page.request.post("/api/profile", { data: { name } });
      if (r.ok()) token = (await r.json()).profileToken;
      else await page.waitForTimeout(10_000);
    }
    expect(token).not.toBe("");
    await page.goto(`/${locale}/profile`);
    await page.evaluate((t) => localStorage.setItem("mafia:profile", t), token);

    expect((await page.request.post("/api/owner/login", { data: { password: "e2e-admin-pw" } })).status()).toBe(200);
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto(`/${locale}/admin`);
    const dlg = page.getByRole("dialog");
    const openPlayers = async () => {
      await page.locator("nav div button[aria-expanded]").click();
      await page.getByRole("button", { name: rtl ? "اللاعبون" : "Players", exact: true }).click();
    };
    await openPlayers();
    await page.locator("li", { hasText: name }).getByRole("button", { name: rtl ? "فتح" : "Open" }).click();
    await expect(dlg.getByTestId("verified-badge")).toHaveCount(0);
    await page.getByTestId("verify-toggle").click();
    await page.getByRole("button", { name: rtl ? "تأكيد" : "Confirm" }).click();
    await expect(dlg.getByTestId("verified-badge").first()).toBeVisible();
    await expect(dlg.getByTestId("verified-badge").first()).toHaveAccessibleName(rtl ? "موثّق" : "Verified");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/verified-admin-${locale}.png` });

    // The member sees it on the home chip and on the profile page.
    const member = await page.context().newPage();
    await member.setViewportSize({ width: 360, height: 760 });
    await member.addInitScript((t) => localStorage.setItem("mafia:profile", t), token);
    await member.goto(`/${locale}`);
    await expect(member.getByRole("button", { name: new RegExp(name) })).toBeVisible();
    await expect(member.getByTestId("verified-badge")).toBeVisible();
    await member.screenshot({ path: `test-results/verified-home-${locale}.png` });
    await member.goto(`/${locale}/profile`);
    await expect(member.getByTestId("profile-verified")).toBeVisible();

    // Renaming drops it.
    await member.locator("input.field").first().fill(`${name} 2`);
    await member.getByRole("button", { name: rtl ? "حفظ" : "Save", exact: true }).click();
    await expect(member.getByTestId("profile-verified")).toHaveCount(0);

    // Verify again, then unverify from the admin (verified by mistake).
    await page.reload();
    await openPlayers();
    await page.locator("li", { hasText: `${name} 2` }).getByRole("button", { name: rtl ? "فتح" : "Open" }).click();
    await page.getByTestId("verify-toggle").click();
    await page.getByRole("button", { name: rtl ? "تأكيد" : "Confirm" }).click();
    await expect(dlg.getByTestId("verified-badge").first()).toBeVisible();
    await page.getByTestId("verify-toggle").click();
    await page.getByRole("button", { name: rtl ? "تأكيد" : "Confirm" }).click();
    await expect(dlg.getByTestId("verified-badge")).toHaveCount(0);
  });
}

for (const locale of ["en", "ar"] as const) {
  test(`v0.18 signed-in creator in ${locale}: storyteller name comes from the profile, with the badge`, async ({ page }) => {
    const name = `Host ${locale}`;
    let token = "";
    let id = "";
    for (let i = 0; i < 8 && !token; i++) {
      const r = await page.request.post("/api/profile", { data: { name } });
      if (r.ok()) {
        const j = await r.json();
        token = j.profileToken;
        id = j.profile.id;
      } else await page.waitForTimeout(10_000);
    }
    expect(token).not.toBe("");
    expect((await page.request.post("/api/owner/login", { data: { password: "e2e-admin-pw" } })).status()).toBe(200);
    expect((await page.request.post(`/api/owner/profiles/${id}/verify`, { data: { verified: true } })).status()).toBe(200);
    await page.setViewportSize({ width: 360, height: 760 });
    await page.addInitScript((t) => localStorage.setItem("mafia:profile", t), token);
    await page.goto(`/${locale}/create`);
    const box = page.getByTestId("create-signed-in");
    await expect(box).toContainText(name);
    await expect(box.getByTestId("verified-badge")).toBeVisible();
    await expect(page.locator("input.field")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/verified-create-${locale}.png` });
    await page.getByRole("button", { name: locale === "ar" ? "إنشاء اللعبة" : "Create game" }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/g/[A-Z2-9]{4}$`));
    const code = page.url().split("/").pop()!;
    const info = await page.request.get(`/api/games/${code}`);
    expect(info.ok()).toBe(true);
  });
}
