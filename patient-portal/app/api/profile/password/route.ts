import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "").trim();

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Please complete both password fields." },
        { status: 400 }
      );
    }
    if (newPassword.length < 4) {
      return NextResponse.json(
        { error: "The new password must be at least 4 characters long." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT password_hash FROM users WHERE id = ? AND role = 'patient' LIMIT 1",
      [patient.id]
    );

    if (rows.length === 0 || !verifyPassword(currentPassword, String(rows[0].password_hash))) {
      return NextResponse.json(
        { error: "The current password you entered is incorrect." },
        { status: 400 }
      );
    }

    await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      hashPassword(newPassword),
      patient.id,
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[patient change password]", err);
    return NextResponse.json(
      { error: "Failed to update password." },
      { status: 500 }
    );
  }
}
