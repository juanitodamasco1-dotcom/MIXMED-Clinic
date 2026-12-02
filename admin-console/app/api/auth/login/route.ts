import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { createAdminSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const fullName = String(body?.fullName ?? "").trim();
    const password = String(body?.password ?? "");

    if (!fullName || !password) {
      return NextResponse.json(
        { error: "Please enter both staff name and password." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, full_name, password_hash
       FROM users
       WHERE LOWER(full_name) = LOWER(?) AND role = 'admin'
       LIMIT 1`,
      [fullName]
    );

    if (rows.length === 0 || !verifyPassword(password, String(rows[0].password_hash))) {
      return NextResponse.json(
        { error: "Invalid staff credentials. Please verify your staff name and password." },
        { status: 401 }
      );
    }

    await createAdminSession(Number(rows[0].id));
    return NextResponse.json({ ok: true, fullName: String(rows[0].full_name) });
  } catch (err) {
    console.error("[admin login]", err);
    return NextResponse.json(
      { error: "Database connection failed. Ensure PHIDE MySQL/MariaDB is running." },
      { status: 500 }
    );
  }
}
