import { expect, test } from "@playwright/test";

test("security headers on pages and API, and no CSP violations on core pages", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  const res = await page.goto("/en");
  const h = res!.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBeTruthy();
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"]).toBeUndefined();
  const api = await page.request.get("/api/games/ZZZZ");
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
  const owner = await page.request.get("/api/owner/summary");
  expect(owner.status()).toBe(401);
  expect(owner.headers()["cache-control"]).toContain("no-store");
  for (const p of ["/en", "/ar", "/en/create", "/ar/help", "/en/profile", "/en/screen", "/ar/admin"]) {
    await page.goto(p);
    await page.waitForTimeout(400);
  }
  // The inline theme script still runs under the policy.
  await page.addInitScript(() => localStorage.setItem("mafia:theme", "light"));
  await page.goto("/en");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
  expect(violations).toEqual([]);
});
