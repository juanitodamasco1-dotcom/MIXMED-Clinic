import { readJson, InputError } from "@/lib/validation";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { getDb } from "@/lib/db";
import { hashPassword, isValidNewPassword } from "@/lib/password";
import { auditEvent, enforceRateLimit } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const blocked = await enforceRateLimit(request, "patient-recover");
    if (blocked) return blocked;
    const body = await readJson(request);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const password = typeof body?.newPassword === "string" ? body.newPassword : "";
    if (!/^[a-f0-9]{64}$/.test(token) || !isValidNewPassword(password)) {
      return NextResponse.json({ error: "Enter a valid clinic-issued recovery code and a password of 12–128 characters." }, { status: 400 });
    }
    const { pool } = await getDb();
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query<RowDataPacket[]>(
        `SELECT user_id FROM clinic.password_reset_tokens WHERE token_hash = ?
         AND expires_at > clock_timestamp() AND used_at IS NULL`,
        [tokenHash]);
      if (!rows.length) {
        await connection.rollback();
        return NextResponse.json({ error: "This recovery code is invalid or expired. Request a new code from the clinic." }, { status: 400 });
      }
      const userId = Number(rows[0].user_id);
      // Every reset path locks the patient before reset-token rows, matching
      // manager issuance and authenticated password changes. The initial lookup
      // is advisory; recheck the token after acquiring the patient lock.
      const [patients] = await connection.query<RowDataPacket[]>(
        "SELECT id FROM clinic.users WHERE id = ? AND role = 'patient' FOR UPDATE", [userId]);
      const [validTokens] = await connection.query<RowDataPacket[]>(
        `SELECT user_id FROM clinic.password_reset_tokens WHERE token_hash = ? AND user_id = ?
         AND expires_at > clock_timestamp() AND used_at IS NULL FOR UPDATE`, [tokenHash, userId]);
      if (!patients.length || !validTokens.length) {
        await connection.rollback();
        return NextResponse.json({ error: "This recovery code is invalid or expired. Request a new code from the clinic." }, { status: 400 });
      }
      await connection.execute("UPDATE clinic.users SET password_hash = ? WHERE id = ? AND role = 'patient'", [hashPassword(password), userId]);
      await connection.execute("DELETE FROM clinic.sessions WHERE user_id = ?", [userId]);
      await connection.execute("UPDATE clinic.password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL", [userId]);
      await auditEvent({ actorId: userId, action: "password.recovered", resourceType: "user", resourceId: userId }, connection);
      await connection.commit();
      return NextResponse.json({ ok: true });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Unable to complete account recovery. Please try again later." }, { status: 500 });
  }
}
