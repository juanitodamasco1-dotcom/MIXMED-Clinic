import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body?.action ?? "verify");
    const fullName = String(body?.fullName ?? "").trim();
    const birthdate = String(body?.birthdate ?? "").trim();
    const newPassword = String(body?.newPassword ?? "").trim();

    if (!fullName || !birthdate) {
      return NextResponse.json(
        { error: "Please enter both your registered full name and birthdate." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, full_name
       FROM users
       WHERE LOWER(full_name) = LOWER(?) AND birthdate = ? AND role = 'patient'
       LIMIT 1`,
      [fullName, birthdate]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No matching patient record found for that name and birthdate." },
        { status: 404 }
      );
    }

    if (action === "verify") {
      return NextResponse.json({
        ok: true,
        verified: true,
        fullName: String(rows[0].full_name),
      });
    }

    if (newPassword.length < 4) {
      return NextResponse.json(
        { error: "Your new password must be at least 4 characters long." },
        { status: 400 }
      );
    }

    await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      hashPassword(newPassword),
      Number(rows[0].id),
    ]);

    return NextResponse.json({
      ok: true,
      reset: true,
      fullName: String(rows[0].full_name),
    });
  } catch (err) {
    console.error("[patient recover]", err);
    return NextResponse.json(
      { error: "Unable to complete account recovery right now." },
      { status: 500 }
    );
  }
}
