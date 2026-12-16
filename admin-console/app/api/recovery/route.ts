import { readJson, InputError, positiveId } from "@/lib/validation";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { auditEvent, enforceRateLimit } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!staff.canManageStaff) return NextResponse.json({ error: "Only a clinic manager can issue recovery codes." }, { status: 403 });
    const blocked = await enforceRateLimit(request, "manager-recover", String(staff.id));
    if (blocked) return blocked;
    const body = await readJson(request);
    if (typeof body.patientId !== "number") throw new InputError("Select a valid patient.");
    const patientId = positiveId(body.patientId, "patient ID");
    const password = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    if (password.length > 128) {
      return NextResponse.json({ error: "Select a valid patient and enter your current password." }, { status: 400 });
    }
    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [managers] = await connection.query<RowDataPacket[]>("SELECT password_hash FROM clinic.users WHERE id = ? AND role = 'admin' AND can_manage_staff = 1 FOR UPDATE", [staff.id]);
      if (!managers.length || !verifyPassword(password, String(managers[0].password_hash))) {
        await connection.rollback();
        return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
      }
      const [patients] = await connection.query<RowDataPacket[]>("SELECT id FROM clinic.users WHERE id = ? AND role = 'patient' FOR UPDATE", [patientId]);
      if (!patients.length) {
        await connection.rollback();
        return NextResponse.json({ error: "Patient not found." }, { status: 404 });
      }
      const token = randomBytes(32).toString("hex");
      await connection.execute("UPDATE clinic.password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL", [patientId]);
      await connection.execute("INSERT INTO clinic.password_reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, CURRENT_TIMESTAMP + INTERVAL '15 minutes')", [createHash("sha256").update(token).digest("hex"), patientId]);
      await auditEvent({ actorId: staff.id, action: "recovery.issued", resourceType: "user", resourceId: patientId }, connection);
      await connection.commit();
      return NextResponse.json({ ok: true, token, expiresInMinutes: 15 }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Unable to issue recovery code." }, { status: 500 });
  }
}
