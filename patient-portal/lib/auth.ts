import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "@/lib/db";
import { getDb } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import type { PatientProfile } from "@/types/clinic";

const PATIENT_SESSION_COOKIE = "mixmed_patient_sid";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 168;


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

export async function createPatientSession(userId: number, expectedPasswordHash?: string): Promise<void> {
  const { pool } = await getDb();
  const token = randomBytes(32).toString("hex");

  const cookieStore = await cookies();
  const previousToken = cookieStore.get(PATIENT_SESSION_COOKIE)?.value;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Serialize session issuance with password changes so old credentials cannot
    // create a fresh session after a concurrent reset revoked existing sessions.
    const [users] = await connection.query<RowDataPacket[]>(
      "SELECT password_hash FROM clinic.users WHERE id = ? AND role = 'patient' FOR UPDATE", [userId]
    );
    if (users.length !== 1 || (expectedPasswordHash && String(users[0].password_hash) !== expectedPasswordHash)) {
      throw new Error("Account credentials changed during authentication.");
    }
    if (validSessionToken(previousToken)) {
      await connection.execute("DELETE FROM clinic.sessions WHERE id = ? AND portal = 'patient'", [sessionId(previousToken)]);
    }
    await connection.execute("DELETE FROM clinic.sessions WHERE expires_at < NOW()");
    await connection.execute(
      `INSERT INTO clinic.sessions (id, user_id, portal, expires_at)
       VALUES (?, ?, 'patient', NOW() + INTERVAL '168 hours')`,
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
    name: PATIENT_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearPatientSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PATIENT_SESSION_COOKIE)?.value;
  if (validSessionToken(token)) {
    try {
      const { pool } = await getDb();
      await pool.execute("DELETE FROM clinic.sessions WHERE id = ? AND portal = 'patient'", [sessionId(token)]);
    } catch {
      // Ignore cleanup errors
    }
  }
  cookieStore.delete(PATIENT_SESSION_COOKIE);
}

interface PatientSessionRow extends PatientProfile {
  lastSeenAnnouncementsAt: string | null;
  lastSeenAppointmentsAt: string | null;
  lastSeenRecordsAt: string | null;
}

export async function getAuthenticatedPatient(): Promise<PatientSessionRow | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PATIENT_SESSION_COOKIE)?.value;
  if (!validSessionToken(token)) return null;

  const { pool } = await getDb();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       u.id,
       u.full_name,
       u.birthdate,
       u.age,
       u.gender,
       u.phone,
       u.address,
       u.blood_type,
       u.allergies,
       u.last_seen_announcements_at,
       u.last_seen_appointments_at,
       u.last_seen_records_at
     FROM clinic.sessions s
     INNER JOIN clinic.users u ON u.id = s.user_id
     WHERE s.id = ?
       AND s.portal = 'patient'
       AND s.expires_at > NOW()
       AND u.role = 'patient'
     LIMIT 1`,
    [sessionId(token)]
  );

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: Number(r.id),
    fullName: String(r.full_name),
    birthdate: r.birthdate ? String(r.birthdate) : null,
    age: r.age !== null && r.age !== undefined ? Number(r.age) : null,
    gender: r.gender ? String(r.gender) : null,
    phone: r.phone ? String(r.phone) : null,
    address: r.address ? String(r.address) : null,
    bloodType: r.blood_type ? String(r.blood_type) : null,
    allergies: r.allergies ? String(r.allergies) : null,
    lastSeenAnnouncementsAt: r.last_seen_announcements_at ? String(r.last_seen_announcements_at) : null,
    lastSeenAppointmentsAt: r.last_seen_appointments_at ? String(r.last_seen_appointments_at) : null,
    lastSeenRecordsAt: r.last_seen_records_at ? String(r.last_seen_records_at) : null,
  };
}
