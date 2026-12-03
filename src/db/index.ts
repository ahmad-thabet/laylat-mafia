import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const g = globalThis as unknown as { __mafiaDb?: Promise<Db> };

async function create(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  // Local development and tests: an embedded Postgres (PGlite) so no server is needed.
  // DATABASE_URL=pglite:memory  or  pglite:./.pglite/dev
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const dir = url.slice("pglite:".length);
    const client = new PGlite(dir === "memory" ? undefined : dir);
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
    return db as unknown as Db;
  }

  // Neon (serverless Pool supports interactive transactions).
  const { Pool, neonConfig } = await import("@neondatabase/serverless");
  if (typeof WebSocket === "undefined") {
    const ws = (await import("ws")).default;
    neonConfig.webSocketConstructor = ws;
  }
  const pool = new Pool({ connectionString: url });
  return drizzleNeon(pool, { schema }) as unknown as Db;
}

export function getDb(): Promise<Db> {
  if (!g.__mafiaDb) g.__mafiaDb = create();
  return g.__mafiaDb;
}

export { schema };
