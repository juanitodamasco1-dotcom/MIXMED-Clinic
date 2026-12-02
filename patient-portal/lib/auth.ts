import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2/promise";
import { getDb } from "@/lib/db";
import type { PatientProfile } from "@/types/clinic";

const PATIENT_SESSION_COOKIE = "mixmed_patient_sid";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export async function createPatientSession(userId: number): Promise<void> {
  const { pool } = await getDb();
  const token = randomBytes(32).toString("hex");

  await pool.execute("DELETE FROM sessions WHERE expires_at < NOW()");
  await pool.execute(
    `INSERT INTO sessions (id, user_id, portal, expires_at)
     VALUES (?, ?, 'patient', DATE_ADD(NOW(), INTERVAL 14 DAY))`,
    [token, userId]
  );

  const cookieStore = await cookies();
  cookieStore.set({
    name: PATIENT_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearPatientSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PATIENT_SESSION_COOKIE)?.value;
  if (token) {
    try {
      const { pool } = await getDb();
      await pool.execute("DELETE FROM sessions WHERE id = ? AND portal = 'patient'", [token]);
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
  if (!token) return null;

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
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.id = ?
       AND s.portal = 'patient'
       AND s.expires_at > NOW()
       AND u.role = 'patient'
     LIMIT 1`,
    [token]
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
