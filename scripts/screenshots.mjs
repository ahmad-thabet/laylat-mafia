// Regenerates docs/screenshots/*.png at 375px in English and Arabic.
// Usage: start the app (DATABASE_URL=pglite:memory ADMIN_PASSWORD=demo-pass pnpm start -p 3100), then
//   ADMIN_PASSWORD=demo-pass \
//   node scripts/screenshots.mjs http://localhost:3100
import { chromium, devices } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

const m = JSON.parse(readFileSync("src/messages/en.json", "utf8"));
const msgs = { en: m, ar: JSON.parse(readFileSync("src/messages/ar.json", "utf8")) };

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

const shot = async (page, name, loc, theme = "dark", prep) => {
  const path = page.url().replace(/\/(en|ar)(\/|$)/, `/${loc}$2`);
  if (path !== page.url()) await page.goto(path);
  await page.evaluate((t) => localStorage.setItem("mafia:theme", t), theme);
  await page.reload();
  await page.waitForTimeout(1200);
  if (prep) await prep(page, loc);
  await page.screenshot({ path: `${out}/${name}-${loc}-${theme}.png` });
};

const anon = await (await browser.newContext(ctxOpts)).newPage();
await anon.goto(`${base}/en`);
for (const loc of ["en", "ar"]) await shot(anon, "home", loc);
await shot(anon, "home", "en", "light");
await shot(anon, "home", "ar", "light");

for (const loc of ["en", "ar"]) await shot(host, "lobby", loc);
await host.goto(`${base}/en/g/${code}`);
await host.getByRole("button", { name: m.lobby.manageRoles }).click();
await host.getByRole("button", { name: m.roles.suggest }).click();
// Sections are collapsed by default: open the Mafia and Special cards sections.
await host.getByRole("button", { name: new RegExp(m.roles.sectionMafia) }).click();
await host.getByRole("button", { name: new RegExp(m.roles.sectionSpecial) }).click();
await host.getByRole("button", { name: m.roles.save }).click();
await host.waitForTimeout(600);
await host.screenshot({ path: `${out}/roles-en-dark.png` });
await host.getByRole("button", { name: m.common.close }).click();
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
await host.waitForTimeout(2500);
const me = players[1];
await me.addInitScript(() => { try { localStorage.setItem("mafia:theme", "dark"); } catch {} });
await me.goto(`${base}/en/profile`);
await me.waitForTimeout(1000);
const ok = me.getByRole("button", { name: "I saved it" });
if (await ok.count()) await me.screenshot({ path: `${out}/profile-recovery-en-dark.png` });
if (await ok.count()) await ok.click();
await me.waitForTimeout(500);
// The avatar picker fills the top of the profile page: scroll to the stats below it.
const showStats = async (page, loc) => {
  await page.getByRole("heading", { name: msgs[loc].profile.byTeam }).scrollIntoViewIfNeeded({ timeout: 8000 }).catch(async () => { console.log("no stats on", page.url(), (await page.locator("h2").allInnerTexts()).join("|")); });
  await page.evaluate(() => window.scrollBy(0, -280));
  await page.waitForTimeout(300);
};
for (const loc of ["en", "ar"]) await shot(me, "profile", loc, "dark", showStats);
if (process.env.ADMIN_PASSWORD) {
  const adminCtx = await browser.newContext(ctxOpts);
  const login = await adminCtx.request.post(`${base}/api/owner/login`, { data: { password: process.env.ADMIN_PASSWORD } });
  if (!login.ok()) throw new Error(`admin login failed: ${login.status()}`);
  const admin = await adminCtx.newPage();
  await admin.addInitScript(() => { try { localStorage.setItem("mafia:theme", "dark"); } catch {} });
  await admin.goto(`${base}/en/admin`);
  await admin.getByRole("main").waitFor();
  await admin.waitForTimeout(1500);
  await admin.screenshot({ path: `${out}/admin-en-dark.png` });
}
await browser.close();
console.log("done", code);
