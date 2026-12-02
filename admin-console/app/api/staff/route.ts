import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const fullName = String(body?.fullName ?? "").trim();
    const staffTitle = String(body?.staffTitle ?? "Clinic Physician").trim() || "Clinic Staff";
    const password = String(body?.password ?? "").trim();

    if (!fullName || password.length < 4) {
      return NextResponse.json(
        { error: "Enter a staff name and a password of at least 4 characters." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM users WHERE LOWER(full_name) = LOWER(?) AND role = 'admin' LIMIT 1",
      [fullName]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: "A staff account with that name already exists." },
        { status: 409 }
      );
    }

    await pool.execute(
      `INSERT INTO users (full_name, password_hash, role, staff_title)
       VALUES (?, ?, 'admin', ?)`,
      [fullName, hashPassword(password), staffTitle]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin create staff]", err);
    return NextResponse.json({ error: "Failed to create staff account." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "").trim();

    if (!currentPassword || newPassword.length < 4) {
      return NextResponse.json(
        { error: "Provide your current password and a new password (min 4 characters)." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT password_hash FROM users WHERE id = ? AND role = 'admin' LIMIT 1",
      [staff.id]
    );

    if (rows.length === 0 || !verifyPassword(currentPassword, String(rows[0].password_hash))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }

    await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      hashPassword(newPassword),
      staff.id,
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin update password]", err);
    return NextResponse.json({ error: "Failed to update password." }, { status: 500 });
  }
}
