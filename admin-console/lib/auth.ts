import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2/promise";
import { getDb } from "@/lib/db";
import type { StaffProfile } from "@/types/clinic";

const ADMIN_SESSION_COOKIE = "mixmed_admin_sid";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export async function createAdminSession(userId: number): Promise<void> {
  const { pool } = await getDb();
  const token = randomBytes(32).toString("hex");

  await pool.execute("DELETE FROM sessions WHERE expires_at < NOW()");
  await pool.execute(
    `INSERT INTO sessions (id, user_id, portal, expires_at)
     VALUES (?, ?, 'admin', DATE_ADD(NOW(), INTERVAL 14 DAY))`,
    [token, userId]
  );

  const cookieStore = await cookies();
  cookieStore.set({
    name: ADMIN_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) {
    try {
      const { pool } = await getDb();
      await pool.execute("DELETE FROM sessions WHERE id = ? AND portal = 'admin'", [token]);
    } catch {
      // Ignore cleanup errors
    }
  }
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

export async function getAuthenticatedStaff(): Promise<StaffProfile | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  const { pool } = await getDb();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       u.id,
       u.full_name,
       u.staff_title
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.id = ?
       AND s.portal = 'admin'
       AND s.expires_at > NOW()
       AND u.role = 'admin'
     LIMIT 1`,
    [token]
  );

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: Number(r.id),
    fullName: String(r.full_name),
    staffTitle: r.staff_title ? String(r.staff_title) : "Clinic Staff",
  };
}
