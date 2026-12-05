import { describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/games/route";
import { GET as adminGet } from "@/app/api/games/[code]/admin/route";
import { PUT as setupPut } from "@/app/api/games/[code]/setup/route";
import { deriveCounts, DEFAULT_SETUP } from "@/lib/game-logic";

type Handler = (req: Request, ctx: { params: Promise<{ code: string }> }) => Promise<Response>;

let ipCounter = 0;
function call(handler: Handler, code: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const req = new Request("http://test/api/x", {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.7.0.${(ipCounter++ % 250) + 1}`,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return handler(req, { params: Promise.resolve({ code }) });
}
const json = async (r: Response) => ({ status: r.status, body: await r.json() });

async function newGame() {
  const c = await json(await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } }));
  return { code: c.body.code as string, st: c.body.storytellerToken as string };
}

describe("v0.13 T4: disabled-card values persist and validate", () => {
  it("stores enabled=false for off cards and keeps their settings", async () => {
    const g = await newGame();
    const setup = { ...DEFAULT_SETUP, cards: { detective: true, doctor: false, sniper: true, bomber: false }, doctorBlocksSniper: true, sniperShots: 3 };
    const put = await json(await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: setup }));
    expect(put.status).toBe(200);
    const admin = await json(await call(adminGet as Handler, g.code, { token: g.st }));
    expect(admin.body.setup.cards.doctor).toBe(false);
    // The hidden doctor setting keeps its stored value.
    expect(admin.body.setup.doctorBlocksSniper).toBe(true);
    expect(admin.body.sniperShots).toBe(3);
  });

  it("accepts a legacy payload without doctorBlocksSniper and sniperShots", async () => {
    const g = await newGame();
    const legacy: Record<string, unknown> = { mafiaCount: 2, boss: true, silent: false, specialMafia: false, cards: { detective: false, doctor: false, sniper: false, bomber: false } };
    const put = await json(await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: legacy }));
    expect(put.status).toBe(200);
    const admin = await json(await call(adminGet as Handler, g.code, { token: g.st }));
    expect(admin.body.setup.doctorBlocksSniper).toBe(false);
  });

  it("rejects a malformed cards shape", async () => {
    const g = await newGame();
    const bad = { ...DEFAULT_SETUP, cards: { detective: "yes" } };
    const put = await json(await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: bad }));
    expect(put.status).toBe(400);
  });

  it("deriveCounts ignores disabled cards", () => {
    const roles = [
      { key: "detective", team: "citizens" as const, count: 1 },
      { key: "doctor", team: "citizens" as const, count: 1 },
      { key: "mafia", team: "mafia" as const, count: 1 },
    ];
    const on = deriveCounts({ ...DEFAULT_SETUP, cards: { detective: true, doctor: false, sniper: false, bomber: false } }, roles);
    expect(on?.detective).toBe(1);
    expect(on?.doctor ?? 0).toBe(0);
  });
});
