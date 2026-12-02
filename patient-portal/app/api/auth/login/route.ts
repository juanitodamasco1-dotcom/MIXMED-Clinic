import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { createPatientSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const fullName = String(body?.fullName ?? "").trim();
    const password = String(body?.password ?? "");

    if (!fullName || !password) {
      return NextResponse.json(
        { error: "Please enter both your full name and password." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, full_name, password_hash
       FROM users
       WHERE LOWER(full_name) = LOWER(?) AND role = 'patient'
       LIMIT 1`,
      [fullName]
    );

    if (rows.length === 0 || !verifyPassword(password, String(rows[0].password_hash))) {
      return NextResponse.json(
        { error: "Invalid patient credentials. Please check your name and password." },
        { status: 401 }
      );
    }

    await createPatientSession(Number(rows[0].id));
    return NextResponse.json({ ok: true, fullName: String(rows[0].full_name) });
  } catch (err) {
    console.error("[patient login]", err);
    return NextResponse.json(
      { error: "Database connection failed. Make sure PHIDE MySQL/MariaDB is accessible." },
      { status: 500 }
    );
  }
}
