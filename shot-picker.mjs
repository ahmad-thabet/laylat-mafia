import { chromium } from "@playwright/test";
const b = await chromium.launch();
for (const L of ["ar", "en"]) {
  const ctx = await b.newContext({ viewport: { width: 375, height: 1100 }, colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.goto(`http://localhost:3100/${L}/profile`);
  const tok = await p.evaluate(async () => {
    const r = await fetch("/api/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Tester" }) });
    return (await r.json()).profileToken;
  });
  await p.evaluate((t) => localStorage.setItem("mafia:profile", t), tok);
  await p.reload();
  await p.getByRole("button", { name: L === "ar" ? "رمز آخر" : "Other emoji" }).click();
  await p.locator("input.emoji-font").fill("😀😀");
  await p.waitForTimeout(400);
  await p.screenshot({ path: `/tmp/picker-${L}-err.png` });
  await p.locator("input.emoji-font").fill("🫠");
  await p.waitForTimeout(400);
  await p.screenshot({ path: `/tmp/picker-${L}-warn.png` });
  await ctx.close();
}
await b.close();
