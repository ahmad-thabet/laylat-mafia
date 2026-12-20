// Regenerates public/help/{ar,en}/1..12.png: annotated 375px screenshots for the help page.
// Usage: start the app (DATABASE_URL=pglite:memory pnpm start -p 3100), then
//   node scripts/help-screenshots.mjs http://localhost:3100 [ar|en]
import { chromium, devices } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3100";
const only = process.argv.slice(3).find((arg) => arg === "en" || arg === "ar");
const partyOnly = process.argv.includes("--party-only");
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname)) throw new Error("Use a local fixture server for help screenshots");
const browser = await chromium.launch();
const mk = async (opts) => {
  const c = await browser.newContext(opts);
  await c.addInitScript(() => { try { localStorage.setItem("mafia:theme", "dark"); } catch {} });
  return c;
};
const ctxOpts = { ...devices["Pixel 5"], viewport: { width: 375, height: 760 }, deviceScaleFactor: 2 };

const NAMES = {
  ar: ["ليلى", "عمر", "سارة", "يوسف", "هدى", "كريم", "نور", "ريم", "زيد"],
  en: ["Layla", "Omar", "Sara", "Yousef", "Huda", "Karim", "Nour", "Rim", "Zaid"],
};
// Short labels drawn on the pictures, in step order.
const LABELS = {
  ar: {
    1: ["أنشئ لعبة", "رمز اللعبة", "ملفي", "الدليل", "اللغة"],
    2: ["رمز اللعبة", "امسح للانضمام", "اللاعبون", "الأدوار"],
    3: ["اسمك", "انضم", "حفظ نتائجي"],
    4: ["قسم المافيا", "عدد المافيا", "قسم البطاقات الخاصة", "قسم المواطنين", "حفظ"],
    5: ["سجل الليل", "النص", "إدارة الجولة"],
    11: ["ترتيب الاستيقاظ", "تثبيت"],
    6: ["اضغط للكشف", "الحالة"],
    7: ["الاسم", "الإحصائيات", "السجل"],
    8: ["رمز الاستعادة", "نسخ الرمز", "حفظته"],
    9: ["إنشاء رمز جديد"],
    10: ["رمز الاستعادة", "استعادة"],
  },
  en: {
    1: ["Create game", "Game code", "Profile", "Guide", "Language"],
    2: ["Game code", "Scan to join", "Players", "Roles"],
    3: ["Your name", "Join", "Save results"],
    4: ["Mafia section", "Number of mafia", "Special cards section", "Citizens section", "Save"],
    5: ["Night log", "Script", "Round controls"],
    11: ["Wake order", "Commit"],
    6: ["Tap to reveal", "Status"],
    7: ["Name", "Stats", "History"],
    8: ["Recovery code", "Copy", "I saved it"],
    9: ["New code"],
    10: ["Recovery code", "Restore"],
  },
};

async function annotate(page, items, noScroll = false) {
  const boxes = [];
  if (!noScroll) for (const [loc] of items) {
    await loc.first().scrollIntoViewIfNeeded();
  }
  await page.waitForTimeout(250);
  for (const [loc, label] of items) boxes.push({ b: await loc.first().boundingBox(), label });
  await page.evaluate((boxes) => {
    const root = document.createElement("div");
    root.id = "ann";
    root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99999;direction:ltr";
    let lastY = -99;
    boxes.forEach(({ b, label }, i) => {
      if (!b) return;
      const x2 = Math.min(b.x + b.width, 365); b = { x: Math.max(b.x, 12), y: b.y, width: 0, height: b.height }; b.width = x2 - b.x;
      const stag = Math.abs(b.y - lastY) < 30 ? 24 : 0; lastY = b.y;
      const o = document.createElement("div");
      o.style.cssText = `position:absolute;left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px;border:3px solid #f5c542;border-radius:14px;box-shadow:0 0 0 2px rgba(0,0,0,.35)`;
      const n = document.createElement("div");
      n.textContent = String(i + 1);
      n.style.cssText = `position:absolute;left:-12px;top:${-14 + stag}px;width:28px;height:28px;border-radius:50%;background:#f5c542;color:#111;font:900 16px system-ui;display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.5)`;
      const c = document.createElement("div");
      c.textContent = label;
      c.dir = "auto";
      c.style.cssText = `position:absolute;left:20px;top:${-16 + stag}px;white-space:nowrap;background:#f5c542;color:#111;font:800 13px system-ui,sans-serif;padding:3px 9px;border-radius:999px;box-shadow:0 2px 6px rgba(0,0,0,.5)`;
      o.append(n, c);
      root.append(o);
      const below = b.y < 30;
      if (below) { n.style.top = `${b.height + 8 - 14 + stag}px`; c.style.top = `${b.height + 8 - 16 + stag}px`; }
      const cw = c.getBoundingClientRect().width || 90;
      if (b.x - 4 + 20 + cw > 369) c.style.left = `${-12 - 6 - cw}px`;
      if (b.x - 4 + parseFloat(c.style.left) < 4) c.style.left = `${4 - (b.x - 4)}px`;
    });
    document.body.append(root);
    for (const o of root.children) { const [n, c] = o.children; const cw = c.getBoundingClientRect().width; const ox = o.getBoundingClientRect().left; if (ox + 20 + cw > 369) c.style.left = `${-12 - 6 - cw}px`; if (ox + parseFloat(c.style.left) < 4) c.style.left = `${4 - ox}px`; }
  }, boxes);
}
const clearAnn = (page) => page.evaluate(() => document.getElementById("ann")?.remove());

// Refresh the affected guide steps in both themes, without generating unrelated profile fixtures.
async function captureParty(locale) {
  const m = JSON.parse(readFileSync(`src/messages/${locale}.json`, "utf8"));
  const fixture = await browser.newContext();
  try {
    const api = fixture.request;
    const create = await api.post(`${base}/api/games`, { data: { storytellerName: locale === "ar" ? "الراوي" : "Fixture host", locale } });
    if (!create.ok()) throw new Error(`Fixture create failed: ${create.status()}`);
    const { code, storytellerToken } = await create.json();
    let playerToken;
    for (const name of NAMES[locale].slice(0, 5)) {
      const joined = await api.post(`${base}/api/games/${code}/join`, { data: { name, locale } });
      if (!joined.ok()) throw new Error(`Fixture join failed: ${joined.status()}`);
      playerToken = (await joined.json()).playerToken;
    }
    const headers = { Authorization: `Bearer ${storytellerToken}` };
    const start = await api.post(`${base}/api/games/${code}/admin/start`, { headers, data: {} });
    if (!start.ok()) throw new Error(`Fixture start failed: ${start.status()}`);
    const { screenCode } = await (await api.get(`${base}/api/games/${code}/admin`, { headers })).json();
    for (const theme of ["dark", "light"]) {
      const out = theme === "dark" ? `public/help/${locale}` : `public/help/${locale}/light`;
      mkdirSync(out, { recursive: true });
      const phoneOpts = { ...ctxOpts, viewport: { width: 375, height: 1470 } };
      const story = await browser.newContext(phoneOpts);
      const player = await browser.newContext(ctxOpts);
      const display = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      try {
        const prep = (ctx, kind, token) => ctx.addInitScript(({ theme, key, token }) => {
          localStorage.setItem("mafia:theme", theme);
          if (key && token) localStorage.setItem(key, token);
        }, { theme, key: kind && `mafia:${code}:${kind}`, token });
        await prep(story, "st", storytellerToken);
        await prep(player, "player", playerToken);
        await prep(display, null, null);
        const host = await story.newPage(), p = await player.newPage(), tv = await display.newPage();
        await host.goto(`${base}/${locale}/g/${code}`);
        await host.getByTestId("connection-status").waitFor();
        await host.getByTestId("night-log").waitFor();
        await host.getByRole("region", { name: m.dash.script }).getByRole("button", { expanded: true }).click();
        // Show the connection bar and the current dashboard, without a sticky step hiding its heading.
        await host.screenshot({ path: `${out}/5.png` });
        await p.goto(`${base}/${locale}/g/${code}`);
        await p.locator(".card-inner").waitFor();
        await p.locator(".card-inner").click();
        await p.locator('.card-inner[data-revealed="true"]').waitFor();
        await p.waitForTimeout(700); // Let the card flip finish before capturing.
        const label = LABELS[locale][6];
        await annotate(p, [[p.locator(".card-inner"), label[0]], [p.getByText(m.common.alive, { exact: true }).first(), label[1]]], true);
        await p.screenshot({ path: `${out}/6.png` });
        await tv.goto(`${base}/${locale}/screen/${screenCode}`);
        await tv.getByTestId("tv-alive").waitFor();
        await tv.getByTestId("tv-sound-gate").waitFor();
        await tv.screenshot({ path: `${out}/12.png` });
      } finally {
        await Promise.all([story.close(), player.close(), display.close()]);
      }
    }
  } finally {
    await fixture.close();
  }
}

if (partyOnly) {
  try {
    for (const locale of ["ar", "en"]) if (!only || only === locale) await captureParty(locale);
  } finally {
    await browser.close();
  }
  process.exit(0);
}

for (const L of ["ar", "en"]) {
  if (only && only !== L) continue;
  const m = JSON.parse(readFileSync(`src/messages/${L}.json`, "utf8"));
  const out = `public/help/${L}`;
  mkdirSync(out, { recursive: true });
  const labels = LABELS[L];
  const snap = async (page, n, items, noScroll = false) => {
    await annotate(page, items.map(([loc, i]) => [loc, labels[n][i]]), noScroll);
    await page.screenshot({ path: `${out}/${n}.png` });
    await clearAnn(page);
  };

  // 1 home
  const anon = await (await mk(ctxOpts)).newPage();
  await anon.goto(`${base}/${L}`);
  await anon.evaluate(() => localStorage.setItem("mafia:theme", "dark"));
  await anon.reload();
  await anon.locator("details > summary").click().catch(() => {});
  await anon.waitForTimeout(600);
  await snap(anon, 1, [
    [anon.getByRole("link", { name: m.common.createGame }), 0],
    [anon.locator("form input").first(), 1],
    [anon.getByRole("link", { name: new RegExp(m.home.signInOrPick) }), 2],
    [anon.getByRole("link", { name: m.home.help }), 3],
    [anon.getByRole("button", { name: m.common.language }), 4],
  ]);

  // Storyteller creates a game
  const host = await (await mk({ ...ctxOpts, viewport: { width: 375, height: 1100 } })).newPage();
  await host.goto(`${base}/${L}/create`);
  await host.evaluate(() => localStorage.setItem("mafia:theme", "dark"));
  await host.getByLabel(m.create.nameLabel).fill(L === "ar" ? "الراوي" : "Host");
  await host.getByRole("button", { name: m.create.submit }).click();
  await host.waitForURL(/\/g\/[A-Z2-9]{4}$/);
  const code = host.url().split("/").pop();

  // 3 join form (a player's phone before joining)
  const players = [];
  const first = await (await mk(ctxOpts)).newPage();
  await first.goto(`${base}/${L}/g/${code}`);
  await first.evaluate(() => localStorage.setItem("mafia:theme", "dark"));
  await first.reload();
  await first.getByLabel(m.join.nameLabel).fill(NAMES[L][0]);
  await first.waitForTimeout(500);
  await snap(first, 3, [
    [first.getByLabel(m.join.nameLabel), 0],
    [first.getByRole("button", { name: m.join.submit, exact: true }), 1],
    [first.getByText(m.profile.joinSave), 2],
  ]);
  await first.getByRole("button", { name: m.join.submit, exact: true }).click();
  players.push(first);
  for (const [i, n] of NAMES[L].slice(1).entries()) {
    const p = await (await mk(ctxOpts)).newPage();
    await p.goto(`${base}/${L}/g/${code}`);
    await p.getByLabel(m.join.nameLabel).fill(n);
    await p.getByRole("button", { name: m.join.submit, exact: true }).click();
    players.push(p);
    if (i === 1) {
      // 2 lobby with 3 players, so the code, QR, players and the roles button fit
      await host.waitForTimeout(3500);
      await host.reload();
      await host.waitForTimeout(1500);
      await host.evaluate(() => window.scrollTo(0, 0));
      await snap(host, 2, [
        [host.getByText(code, { exact: true }).first(), 0],
        [host.locator("svg[aria-label='QR code']"), 1],
        [host.getByRole("list").first(), 2],
        [host.getByRole("button", { name: m.lobby.manageRoles }), 3],
      ], true);
    }
  }
  await host.waitForTimeout(3500);

  // 4 roles dialog
  await host.getByRole("button", { name: m.lobby.manageRoles }).click();
  await host.getByRole("button", { name: m.roles.suggest }).click();
  await host.getByRole("button", { name: new RegExp(m.roles.sectionMafia) }).click();
  await host.getByRole("group", { name: m.roles.mafiaCount }).getByRole("button", { name: m.roles.plus }).click();
  await host.getByRole("checkbox", { name: new RegExp(m.roles.silentToggle.split(" (")[0].replace(/[()]/g, "")) }).check();
  await host.getByRole("button", { name: new RegExp(m.roles.sectionSpecial) }).click();
  for (const e of [/🎯/, /💣/]) {
    const chip = host.getByRole("button", { name: e }).first();
    if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  }
  await host.setViewportSize({ width: 375, height: 1700 });
  await host.waitForTimeout(500);
  await snap(host, 4, [
    [host.getByRole("heading", { name: new RegExp(m.roles.sectionMafia) }), 0],
    [host.getByRole("group", { name: m.roles.mafiaCount }), 1],
    [host.getByRole("heading", { name: new RegExp(m.roles.sectionSpecial) }), 2],
    [host.getByRole("heading", { name: new RegExp(m.roles.sectionCitizens) }), 3],
    [host.getByRole("button", { name: m.roles.save }), 4],
  ], true);
  await host.setViewportSize({ width: 375, height: 1100 });
  await host.getByRole("button", { name: m.roles.save }).click();
  await host.waitForTimeout(600);
  await host.getByRole("button", { name: m.common.close }).click();

  // start and deal
  await host.getByRole("button", { name: m.lobby.startRound }).click();
  await host.waitForTimeout(2500);

  // 5 dashboard: night log, script, round controls
  await host.evaluate(() => window.scrollTo(0, 0));
  await host.setViewportSize({ width: 375, height: 1500 });
  await host.waitForTimeout(500);
  await host.getByTestId("night-log").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await host.evaluate(() => window.scrollBy(0, -50));
  await snap(host, 5, [
    [host.getByTestId("night-log"), 0],
    [host.getByRole("region", { name: m.dash.script }), 1],
    [host.locator("nav"), 2],
  ], true);

  // 11 wake order editor, open, next to the commit button
  await host.getByTestId("wake-order").locator("summary").click();
  await host.waitForTimeout(400);
  await host.getByTestId("wake-order").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await host.evaluate(() => window.scrollBy(0, -40));
  await snap(host, 11, [
    [host.getByTestId("wake-order"), 0],
  ], true);
  await host.setViewportSize({ width: 375, height: 1100 });

  // 12 the TV screen (plain picture, no labels: it is a landscape screen)
  {
    const screenCode = await host.evaluate(async (c) => {
      const token = localStorage.getItem(`mafia:${c}:st`);
      const st = await (await fetch(`/api/games/${c}/admin`, { headers: { Authorization: `Bearer ${token}` } })).json();
      return st.screenCode;
    }, code);
    const tv = await (await mk({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
    await tv.goto(`${base}/${L}/screen/${screenCode}`);
    await tv.evaluate(() => localStorage.setItem("mafia:theme", "dark"));
    await tv.reload();
    await tv.waitForTimeout(2500);
    await tv.screenshot({ path: `${out}/12.png` });
    await tv.context().close();
  }

  // 6 player card (a player who is not the sniper)
  const p6 = players[1];
  await p6.reload();
  await p6.locator(".card-inner").waitFor({ timeout: 10000 });
  await p6.locator(".card-inner").click();
  await p6.waitForTimeout(1200);
  await snap(p6, 6, [
    [p6.locator(".card-inner"), 0],
    [p6.getByText(m.common.alive, { exact: true }).first(), 1],
  ]);

  // 8 recovery code, 7 stats, 9 restore and change
  const pp = players[2];
  await pp.goto(`${base}/${L}/profile`);
  await pp.waitForTimeout(1200);
  await snap(pp, 8, [
    [pp.locator("p.font-mono"), 0],
    [pp.getByRole("button", { name: m.profile.recoveryCopy }), 1],
    [pp.getByRole("button", { name: m.profile.recoverySaved }), 2],
  ]);
  await pp.getByRole("button", { name: m.profile.recoverySaved }).click();
  await pp.waitForTimeout(600);
  await host.evaluate(async (c) => {
    const token = localStorage.getItem(`mafia:${c}:st`);
    const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const st = await (await fetch(`/api/games/${c}/admin`, { headers: h })).json();
    for (const p of st.players.filter((x) => x.role?.team === "mafia")) {
      await fetch(`/api/games/${c}/admin/alive`, { method: "POST", headers: h, body: JSON.stringify({ playerId: p.id, alive: false }) });
    }
  }, code);
  await host.waitForTimeout(1000);
  await pp.reload();
  await pp.waitForTimeout(1200);
  await snap(pp, 7, [
    [pp.locator("input").first(), 0],
    [pp.getByText(m.profile.winRate).first().locator("xpath=ancestor::div[contains(@class,'grid')][1]"), 1],
    [pp.getByText(m.profile.history).first(), 2],
  ]);
  const regen = pp.getByRole("button", { name: m.profile.recoveryRegen });
  await regen.scrollIntoViewIfNeeded();
  await pp.waitForTimeout(300);
  await snap(pp, 9, [
    [regen, 0],
  ]);
  // 10 restore on a fresh phone
  const fresh = await (await mk(ctxOpts)).newPage();
  await fresh.goto(`${base}/${L}/profile`);
  await fresh.evaluate(() => localStorage.setItem("mafia:theme", "dark"));
  await fresh.reload();
  await fresh.getByPlaceholder("XXXX-XXXX-XXXX").fill("H3KJ-KF9P-MSPV");
  await fresh.waitForTimeout(500);
  await snap(fresh, 10, [
    [fresh.getByPlaceholder("XXXX-XXXX-XXXX"), 0],
    [fresh.getByRole("button", { name: m.profile.restore, exact: true }), 1],
  ]);
}
await browser.close();
console.log("done");
