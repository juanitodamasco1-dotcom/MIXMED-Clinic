import { readJson, InputError } from "@/lib/validation";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { createAdminSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DUMMY_PASSWORD_HASH, MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";

import { enforceRateLimit } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const fullName = String(body?.fullName ?? "").trim();
    const password = String(body?.password ?? "");

    if (!fullName || fullName.length > 120 || !password || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: "Please enter both staff name and password." },
        { status: 400 }
      );
    }

    const limited = await enforceRateLimit(request, "admin-login", fullName);
    if (limited) return limited;

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, full_name, password_hash
       FROM clinic.users
       WHERE LOWER(full_name) = LOWER(?) AND role = 'admin'
       LIMIT 1`,
      [fullName]
    );

    const passwordMatches = verifyPassword(password, rows.length ? String(rows[0].password_hash) : DUMMY_PASSWORD_HASH);
    if (rows.length === 0 || !passwordMatches) {
      return NextResponse.json(
        { error: "Staff account not found or incorrect password. Please check your staff name and password." },
        { status: 401 }
      );
    }

    await createAdminSession(Number(rows[0].id), String(rows[0].password_hash));
    return NextResponse.json({ ok: true, fullName: String(rows[0].full_name) });
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Authentication failed unexpectedly.");
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
