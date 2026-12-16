import { InputError } from "./validation";
import { Pool, types } from "pg";
import { pgOptions } from "./postgres-config";
import { DatabasePool } from "./postgres-adapter";
export type { RowDataPacket, ResultSetHeader, PoolConnection } from "./postgres-adapter";

// Preserve date-only values and timestamps as strings for existing portal views.
types.setTypeParser(1082, value => value);
types.setTypeParser(1114, value => value);
types.setTypeParser(1184, value => value);

declare global { var __mixmedPatientPostgresPool: DatabasePool | undefined; }

// Supabase transaction pooling: no named prepared statements, session settings,
// schema bootstrap or default account creation are performed in requests.
export async function getDb(): Promise<{ pool: DatabasePool }> {
  if (!process.env.DATABASE_URL) throw new InputError("Clinic database setup is incomplete. Please contact the clinic administrator.", 503);
  if (!globalThis.__mixmedPatientPostgresPool) {
    const pool = new Pool(pgOptions());
    pool.on("error", () => { console.error("Idle database connection failed."); });
    globalThis.__mixmedPatientPostgresPool = new DatabasePool(pool);
  }
  return { pool: globalThis.__mixmedPatientPostgresPool };
}
