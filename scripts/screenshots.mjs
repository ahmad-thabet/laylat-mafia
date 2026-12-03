// Regenerates docs/screenshots/*.png at 375px in English and Arabic.
// Usage: start the app (DATABASE_URL=pglite:memory pnpm start -p 3100), then
//   node scripts/screenshots.mjs http://localhost:3100
import { chromium, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3100";
const out = "docs/screenshots";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctxOpts = { ...devices["Pixel 5"], viewport: { width: 375, height: 760 }, deviceScaleFactor: 2 };

const host = await (await browser.newContext(ctxOpts)).newPage();
await host.goto(`${base}/en/create`);
await host.getByLabel("Your name (Storyteller)").fill("Host");
await host.getByRole("button", { name: "Create game" }).click();
await host.waitForURL(/\/en\/g\/[A-Z2-9]{4}$/);
const code = host.url().split("/").pop();

const players = [];
for (const n of ["Layla", "Omar", "Sara", "Yousef", "Huda", "Karim", "Nour"]) {
  const p = await (await browser.newContext(ctxOpts)).newPage();
  await p.goto(`${base}/en/g/${code}`);
  await p.getByLabel("Your name").fill(n);
  await p.getByRole("button", { name: "Join", exact: true }).click();
  await p.getByText("Waiting for the Storyteller to start...").waitFor();
  players.push(p);
}
await host.waitForTimeout(3500);

const shot = async (page, name, loc, theme = "dark") => {
  const path = page.url().replace(/\/(en|ar)(\/|$)/, `/${loc}$2`);
  if (path !== page.url()) await page.goto(path);
  await page.evaluate((t) => localStorage.setItem("mafia:theme", t), theme);
  await page.reload();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${name}-${loc}-${theme}.png` });
};

const anon = await (await browser.newContext(ctxOpts)).newPage();
await anon.goto(`${base}/en`);
for (const loc of ["en", "ar"]) await shot(anon, "home", loc);
await shot(anon, "home", "en", "light");
await shot(anon, "home", "ar", "light");

for (const loc of ["en", "ar"]) await shot(host, "lobby", loc);
await host.goto(`${base}/en/g/${code}`);
await host.getByRole("button", { name: "Roles and deck" }).click();
await host.getByRole("button", { name: "Suggest deck" }).click();
for (const e of ["💣", "🎯", "🤐"]) await host.locator("li", { hasText: e }).getByRole("button", { name: "More" }).click();
await host.getByRole("button", { name: "Save roles" }).click();
await host.waitForTimeout(500);
await host.screenshot({ path: `${out}/roles-en-dark.png` });
await host.getByRole("button", { name: "Close" }).click();
await host.getByRole("button", { name: "Start round" }).click();
await host.waitForTimeout(2000);
for (const loc of ["en", "ar"]) await shot(host, "storyteller", loc);
await shot(host, "storyteller", "en", "light");

const reveal = async (loc) => {
  const url = players[0].url().replace(/\/(en|ar)(\/|$)/, `/${loc}$2`);
  await players[0].goto(url);
  await players[0].locator(".card-inner").waitFor({ timeout: 10000 });
  await players[0].locator(".card-inner").click();
  await players[0].waitForTimeout(1500);
  await players[0].screenshot({ path: `${out}/card-${loc}-dark.png` });
};
await reveal("en");
await reveal("ar");
// Finish a round so the profile and admin pages have data
await host.goto(`${base}/en/g/${code}`);
await host.evaluate(async (c) => {
  const token = localStorage.getItem(`mafia:${c}:st`);
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const st = await (await fetch(`/api/games/${c}/admin`, { headers: h })).json();
  for (const p of st.players.filter((x) => x.role?.team === "mafia")) {
    await fetch(`/api/games/${c}/admin/alive`, { method: "POST", headers: h, body: JSON.stringify({ playerId: p.id, alive: false }) });
  }
}, code);
await host.waitForTimeout(1000);
const me = players[1];
await me.goto(`${base}/en/profile`);
await me.waitForTimeout(1000);
const ok = me.getByRole("button", { name: "I saved it" });
if (await ok.count()) await me.screenshot({ path: `${out}/profile-recovery-en-dark.png` });
if (await ok.count()) await ok.click();
await me.waitForTimeout(500);
for (const loc of ["en", "ar"]) await shot(me, "profile", loc);
if (process.env.ADMIN_PASSWORD) {
  const admin = await (await browser.newContext(ctxOpts)).newPage();
  await admin.goto(`${base}/en/admin`);
  await admin.getByLabel("Admin password").fill(process.env.ADMIN_PASSWORD);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await admin.getByRole("heading", { name: "Players" }).waitFor();
  await admin.waitForTimeout(800);
  await admin.screenshot({ path: `${out}/admin-en-dark.png` });
}
await browser.close();
console.log("done", code);
