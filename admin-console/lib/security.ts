import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolConnection, RowDataPacket } from "@/lib/db";
import { getDb } from "@/lib/db";

export async function enforceRateLimit(request: Request, action: string, identifier?: string): Promise<Response | null> {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (process.env.NODE_ENV === "production" && (!secret || secret.length < 32)) {
    throw new Error("RATE_LIMIT_SECRET must contain at least 32 characters.");
  }
  // Only trust the platform-controlled IP header on Vercel. Else use one shared
  // bucket; deployment behind another proxy must explicitly adapt this policy.
  const ip = process.env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown"
    : "local";
  const seconds = action.includes("register") ? 3600 : 900;
  const limit = action.includes("register") || action.includes("recover") ? 5 : 10;
  const window = Math.floor(Date.now() / (seconds * 1000));
  const identities = [`ip:${ip}`];
  if (identifier) identities.push(`account:${identifier.trim().toLowerCase().slice(0, 200)}`);
  const { pool } = await getDb();
  for (const identity of identities) {
    const key = createHmac("sha256", secret || "mixmed-local-development-only")
      .update(`${action}:${identity}:${window}`).digest("hex");
    const connection = await pool.getConnection();
    try {
      const [rows] = await connection.query<RowDataPacket[]>(
        `INSERT INTO clinic.rate_limits (bucket_key, attempts, expires_at)
         VALUES (?, 1, NOW() + (? * INTERVAL '1 second'))
         ON CONFLICT (bucket_key) DO UPDATE SET attempts = rate_limits.attempts + 1
         RETURNING attempts`, [key, seconds * 2]);
      if (Number(rows[0].attempts) > limit) {
        return NextResponse.json({ error: "Too many attempts. Please try again later." }, {
          status: 429, headers: { "Retry-After": String(seconds - Math.floor(Date.now() / 1000) % seconds), "Cache-Control": "no-store" },
        });
      }
    } finally { connection.release(); }
  }
  return null;
}

export async function auditEvent(event: {
  actorId: number; action: string; resourceType: string; resourceId?: number | string | null;
}, connection?: PoolConnection): Promise<void> {
  const executor = connection || (await getDb()).pool;
  await executor.execute(
    "INSERT INTO clinic.audit_logs (actor_id, action, resource_type, resource_id) VALUES (?, ?, ?, ?)",
    [event.actorId, event.action, event.resourceType, event.resourceId == null ? null : String(event.resourceId)]);
}
