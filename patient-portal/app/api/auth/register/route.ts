import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { createPatientSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { calculateAgeFromBirthdate, hashPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const fullName = String(body?.fullName ?? "").trim();
    const birthdate = String(body?.birthdate ?? "").trim();
    const gender = String(body?.gender ?? "Male").trim();
    const phone = String(body?.phone ?? "").trim() || null;
    const address = String(body?.address ?? "").trim();
    const bloodType = String(body?.bloodType ?? "").trim() || null;
    const allergies = String(body?.allergies ?? "").trim() || null;
    const password = String(body?.password ?? "");

    if (!fullName || !birthdate || !address || !password) {
      return NextResponse.json(
        { error: "Please complete all required registration fields." },
        { status: 400 }
      );
    }
    if (password.length < 4) {
      return NextResponse.json(
        { error: "Password must be at least 4 characters long." },
        { status: 400 }
      );
    }

    const age = calculateAgeFromBirthdate(birthdate) ?? 0;
    const { pool } = await getDb();

    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM users WHERE LOWER(full_name) = LOWER(?) AND role = 'patient' LIMIT 1",
      [fullName]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: "A patient account with this full name already exists." },
        { status: 409 }
      );
    }

    const [insertRes] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users
        (full_name, password_hash, role, birthdate, age, gender, phone, address, blood_type, allergies)
       VALUES (?, ?, 'patient', ?, ?, ?, ?, ?, ?, ?)`,
      [
        fullName,
        hashPassword(password),
        birthdate,
        age,
        gender,
        phone,
        address,
        bloodType,
        allergies,
      ]
    );

    await createPatientSession(insertRes.insertId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[patient register]", err);
    return NextResponse.json(
      { error: "Failed to register account. Please try again." },
      { status: 500 }
    );
  }
}
