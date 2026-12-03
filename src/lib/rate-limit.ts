import { and, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ApiError } from "./errors";

/**
 * Fixed-window per-IP rate limit stored in Postgres (table rate_limits).
 * Chosen over Upstash Redis to keep the stack to one free service.
 * Behind a shared Wi-Fi many phones share one IP, so join limits are generous.
 */
export async function rateLimit(req: Request, bucket: string, limit: number, windowSec = 60) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim() || "local";
  const windowStart = Math.floor(Date.now() / 1000 / windowSec);
  const db = await getDb();
  const key = `${bucket}:${ip}`;
  const rows = await db
    .insert(schema.rateLimits)
    .values({ key, windowStart, hits: 1 })
    .onConflictDoUpdate({
      target: [schema.rateLimits.key, schema.rateLimits.windowStart],
      set: { hits: sql`${schema.rateLimits.hits} + 1` },
    })
    .returning({ hits: schema.rateLimits.hits });
  if (rows[0].hits > limit) {
    throw new ApiError(429, "RATE_LIMITED", "Too many requests, slow down");
  }
  if (Math.random() < 0.02) {
    await db
      .delete(schema.rateLimits)
      .where(and(lt(schema.rateLimits.windowStart, windowStart - 5)));
  }
}
