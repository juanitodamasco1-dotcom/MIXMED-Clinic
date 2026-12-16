import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "@/lib/db";
import { getDb } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import type { StaffProfile } from "@/types/clinic";

const ADMIN_SESSION_COOKIE = "mixmed_admin_sid";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;


function sessionId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function validSessionToken(token: string | undefined): token is string {
  return Boolean(token && /^[a-f0-9]{64}$/.test(token));
}

// Commit the password change and session revocation together, rejecting stale
// password verification when another request changed the password concurrently.
export async function replacePasswordAndRevokeSessions(
  userId: number, currentHash: string, newHash: string
): Promise<boolean> {
  const { pool } = await getDb();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute<import("@/lib/db").ResultSetHeader>(
      "UPDATE clinic.users SET password_hash = ? WHERE id = ? AND password_hash = ?",
      [newHash, userId, currentHash]
    );
    if (result.affectedRows !== 1) {
      await connection.rollback();
      return false;
    }
    await connection.execute("DELETE FROM clinic.sessions WHERE user_id = ?", [userId]);
    await connection.execute(
      "UPDATE clinic.password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL",
      [userId]
    );
    await auditEvent({ actorId: userId, action: "password.change", resourceType: "user", resourceId: userId }, connection);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function createAdminSession(userId: number, expectedPasswordHash?: string): Promise<void> {
  const { pool } = await getDb();
  const token = randomBytes(32).toString("hex");

  const cookieStore = await cookies();
  const previousToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Serialize session issuance with password changes so old credentials cannot
    // create a fresh session after a concurrent reset revoked existing sessions.
    const [users] = await connection.query<RowDataPacket[]>(
      "SELECT password_hash FROM clinic.users WHERE id = ? AND role = 'admin' FOR UPDATE", [userId]
    );
    if (users.length !== 1 || (expectedPasswordHash && String(users[0].password_hash) !== expectedPasswordHash)) {
      throw new Error("Account credentials changed during authentication.");
    }
    if (validSessionToken(previousToken)) {
      await connection.execute("DELETE FROM clinic.sessions WHERE id = ? AND portal = 'admin'", [sessionId(previousToken)]);
    }
    await connection.execute("DELETE FROM clinic.sessions WHERE expires_at < NOW()");
    await connection.execute(
      `INSERT INTO clinic.sessions (id, user_id, portal, expires_at)
       VALUES (?, ?, 'admin', NOW() + INTERVAL '8 hours')`,
      [sessionId(token), userId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  cookieStore.set({
    name: ADMIN_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (validSessionToken(token)) {
    try {
      const { pool } = await getDb();
      await pool.execute("DELETE FROM clinic.sessions WHERE id = ? AND portal = 'admin'", [sessionId(token)]);
    } catch {
      // Ignore cleanup errors
    }
  }
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

export async function getAuthenticatedStaff(): Promise<StaffProfile | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!validSessionToken(token)) return null;

  const { pool } = await getDb();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       u.id,
       u.full_name,
       u.staff_title,
       u.can_manage_staff
     FROM clinic.sessions s
     INNER JOIN clinic.users u ON u.id = s.user_id
     WHERE s.id = ?
       AND s.portal = 'admin'
       AND s.expires_at > NOW()
       AND u.role = 'admin'
     LIMIT 1`,
    [sessionId(token)]
  );

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: Number(r.id),
    fullName: String(r.full_name),
    staffTitle: r.staff_title ? String(r.staff_title) : "Clinic Staff",
    canManageStaff: Boolean(r.can_manage_staff),
  };
}
