import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { ApiError } from "./errors";

const isDup = (e: unknown) => String((e as { cause?: { message?: string } })?.cause?.message ?? e).includes("report_templates_name_uq");
import { SPEC_VERSION, specSchema } from "./report-spec";

const { reportTemplates } = schema;
const nameSchema = z.string().trim().min(1).max(60);
const idSchema = z.string().uuid();

const row = (t: typeof reportTemplates.$inferSelect) => ({
  id: t.id,
  name: t.name,
  spec: t.spec,
  specVersion: t.specVersion,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
});

export async function listTemplates() {
  const db = await getDb();
  const rows = await db.select().from(reportTemplates).orderBy(desc(reportTemplates.updatedAt)).limit(100);
  return { templates: rows.map(row) };
}

export async function createTemplate(input: unknown) {
  const parsed = z.object({ name: nameSchema, spec: specSchema }).strict().parse(input);
  const db = await getDb();
  try {
    const [t] = await db.insert(reportTemplates).values({ name: parsed.name, spec: parsed.spec, specVersion: SPEC_VERSION }).returning();
    return row(t);
  } catch (e) {
    if (isDup(e)) throw new ApiError(409, "NAME_TAKEN", "That name is already taken");
    throw e;
  }
}

export async function renameTemplate(id: string, input: unknown) {
  if (!idSchema.safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  const { name } = z.object({ name: nameSchema }).strict().parse(input);
  const db = await getDb();
  let rows;
  try {
    rows = await db.update(reportTemplates).set({ name, updatedAt: sql`now()` }).where(eq(reportTemplates.id, id)).returning();
  } catch (e) {
    if (isDup(e)) throw new ApiError(409, "NAME_TAKEN", "That name is already taken");
    throw e;
  }
  if (rows.length === 0) throw new ApiError(404, "NOT_FOUND", "Not found");
  return row(rows[0]);
}

export async function deleteTemplate(id: string) {
  if (!idSchema.safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  const db = await getDb();
  // Deletes this row only; never touches games or profiles.
  const rows = await db.delete(reportTemplates).where(eq(reportTemplates.id, id)).returning({ id: reportTemplates.id });
  if (rows.length === 0) throw new ApiError(404, "NOT_FOUND", "Not found");
  return { ok: true };
}
