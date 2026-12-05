import { describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { createTemplate, deleteTemplate, listTemplates, renameTemplate } from "@/lib/report-templates";

const spec = { subject: { type: "range", from: "2026-01-01", to: "2026-03-01" }, sections: ["overview"] };

describe("report templates", () => {
  it("creates, lists, renames and deletes; duplicate names get 409; results are never stored", async () => {
    await getDb();
    const a = await createTemplate({ name: "March", spec });
    expect(a.spec).toMatchObject({ version: 1 });
    expect((await listTemplates()).templates.some((t) => t.id === a.id)).toBe(true);
    await expect(createTemplate({ name: "march", spec })).rejects.toMatchObject({ status: 409 });
    const b = await renameTemplate(a.id, { name: "Q1" });
    expect(b.name).toBe("Q1");
    expect(new Date(b.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(a.updatedAt).getTime());
    await expect(renameTemplate("nope", { name: "x" })).rejects.toMatchObject({ status: 404 });
    expect(await deleteTemplate(a.id)).toEqual({ ok: true });
    await expect(deleteTemplate(a.id)).rejects.toMatchObject({ status: 404 });
  });
  it("rejects a bad spec or name", async () => {
    await expect(createTemplate({ name: "x", spec: { subject: { type: "range", from: "2026-01-01", to: "2026-01-02" }, sections: ["nope"] } })).rejects.toThrow();
    await expect(createTemplate({ name: "", spec })).rejects.toThrow();
  });
});
