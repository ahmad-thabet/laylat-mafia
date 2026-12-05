import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/csv";
import { screenState, publicInfo } from "@/lib/service";

const reqFrom = (ip: string) => new Request("http://test/x", { headers: { "x-forwarded-for": ip } });

describe("CSV injection (v0.18.2)", () => {
  it("text starting with a formula character is written as text", () => {
    for (const bad of ["=1+1", "+1", "-1+2", "@SUM(A1)", "\t=1", "\r=1"]) {
      expect(csvCell(bad).replace(/^"/, "")[0]).toBe("'");
    }
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
  });
  it("numbers, empty values and ordinary text are unchanged; commas and quotes are quoted", () => {
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(0.5)).toBe("0.5");
    expect(csvCell(null)).toBe("");
    expect(csvCell("Sam")).toBe("Sam");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });
});

describe("guessing limits (v0.18.2)", () => {
  it("wrong TV codes from one IP get 429 after a burst; other IPs and the 404 shape are unaffected", async () => {
    const r = reqFrom("203.0.113.9");
    let last = 0;
    for (let i = 0; i < 40; i++) {
      try {
        await screenState("ZZZZ", r);
      } catch (e) {
        last = (e as { status: number }).status;
      }
    }
    expect(last).toBe(429);
    await expect(screenState("ZZZZ", reqFrom("203.0.113.10"))).rejects.toMatchObject({ status: 404 });
  });
  it("game lookups are limited per IP", async () => {
    const r = reqFrom("203.0.113.20");
    let status = 0;
    for (let i = 0; i < 130; i++) {
      try {
        await publicInfo("ZZZZ", r);
      } catch (e) {
        status = (e as { status: number }).status;
      }
    }
    expect(status).toBe(429);
  });
});
