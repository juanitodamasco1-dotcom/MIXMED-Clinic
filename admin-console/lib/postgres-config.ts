import type { PoolConfig } from "pg";

export function pgOptions(env: NodeJS.ProcessEnv = process.env): PoolConfig {
  let url: URL;
  try { url = new URL(env.DATABASE_URL || ""); }
  catch { throw new Error("Set DATABASE_URL to the server-only Supabase PostgreSQL connection string."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username || !url.password || !url.pathname.slice(1)) {
    throw new Error("DATABASE_URL must include a PostgreSQL hostname, database and credentials.");
  }
  // pg connection-string SSL parameters can override the verified ssl object.
  // Do not accept any URL setting that could weaken certificate verification.
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert", "ssl", "options"]) {
    if (url.searchParams.has(key)) throw new Error("Use DATABASE_SSL_CA for TLS; remove SSL/options parameters from DATABASE_URL.");
  }
  const production = env.NODE_ENV === "production" || Boolean(env.VERCEL);
  if (production && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Production requires hosted PostgreSQL.");
  }
  const max = Number(env.DATABASE_CONNECTION_LIMIT || 3);
  if (!Number.isInteger(max) || max < 1 || max > 10) throw new Error("DATABASE_CONNECTION_LIMIT must be 1–10.");
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, minVersion: "TLSv1.2", ...(env.DATABASE_SSL_CA ? { ca: env.DATABASE_SSL_CA.replace(/\\n/g, "\n") } : {}) },
    max, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000,
    // Backend timeouts are set locally inside transactions and on the actual
    // runtime login role. Transaction poolers may discard startup GUC settings.
    query_timeout: 20000,
    application_name: "mixmed-clinic",
    allowExitOnIdle: true,
  };
}
