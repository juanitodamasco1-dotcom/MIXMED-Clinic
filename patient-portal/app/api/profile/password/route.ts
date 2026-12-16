import { readJson, InputError } from "@/lib/validation";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { createPatientSession, getAuthenticatedPatient, replacePasswordAndRevokeSessions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword, isValidNewPassword, MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";

import { enforceRateLimit } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJson(request);
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "");

    if (!currentPassword || currentPassword.length > MAX_PASSWORD_LENGTH || !newPassword) {
      return NextResponse.json(
        { error: "Please complete both password fields." },
        { status: 400 }
      );
    }
    if (!isValidNewPassword(newPassword)) {
      return NextResponse.json(
        { error: "The new password must contain 12 to 128 characters." },
        { status: 400 }
      );
    }

    const limited = await enforceRateLimit(request, "patient-password", String(patient.id));
    if (limited) return limited;

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT password_hash FROM clinic.users WHERE id = ? AND role = 'patient' LIMIT 1",
      [patient.id]
    );

    if (rows.length === 0 || !verifyPassword(currentPassword, String(rows[0].password_hash))) {
      return NextResponse.json(
        { error: "The current password you entered is incorrect." },
        { status: 400 }
      );
    }

    const newHash = hashPassword(newPassword);
    const changed = await replacePasswordAndRevokeSessions(patient.id, String(rows[0].password_hash), newHash);
    if (!changed) {
      return NextResponse.json({ error: "Your password changed during this request. Please sign in again." }, { status: 409 });
    }
    await createPatientSession(patient.id, newHash);

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Patient password update failed unexpectedly.");
    return NextResponse.json(
      { error: "Failed to update password." },
      { status: 500 }
    );
  }
}
