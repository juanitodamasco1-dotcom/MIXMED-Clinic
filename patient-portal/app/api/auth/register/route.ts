import { readJson, InputError, emailAddress } from "@/lib/validation";
import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "@/lib/db";
import { createPatientSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { calculateAgeFromBirthdate, hashPassword, isValidNewPassword } from "@/lib/password";

import { enforceRateLimit } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = emailAddress(body.email);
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
    if (!isValidNewPassword(password)) {
      return NextResponse.json(
        { error: "Password must contain 12 to 128 characters." },
        { status: 400 }
      );
    }

    if (fullName.length > 120 || address.length > 2000 || (phone?.length ?? 0) > 32 || gender.length > 24 || (bloodType?.length ?? 0) > 8 || (allergies?.length ?? 0) > 255) {
      return NextResponse.json({ error: "One or more profile fields is too long." }, { status: 400 });
    }
    const parsedBirthdate = new Date(birthdate + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate) || !Number.isFinite(parsedBirthdate.getTime()) || parsedBirthdate.toISOString().slice(0, 10) !== birthdate || parsedBirthdate > new Date()) {
      return NextResponse.json({ error: "Please enter a valid birthdate that is not in the future." }, { status: 400 });
    }
    const limited = await enforceRateLimit(request, "patient-register", email);
    if (limited) return limited;
    const age = calculateAgeFromBirthdate(birthdate) ?? 0;
    const { pool } = await getDb();

    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM clinic.users WHERE LOWER(email) = ? AND role = 'patient' LIMIT 1",
      [email]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: "A patient account with this email address already exists." },
        { status: 409 }
      );
    }

    const [insertRes] = await pool.execute<ResultSetHeader>(
      `INSERT INTO clinic.users
        (full_name, email, password_hash, role, birthdate, age, gender, phone, address, blood_type, allergies)
       VALUES (?, ?, ?, 'patient', ?, ?, ?, ?, ?, ?, ?)`,
      [
        fullName,
        email,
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
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505" &&
        "constraint" in error && error.constraint === "uq_users_email_role") {
      return NextResponse.json({ error: "A patient account with this email address already exists." }, { status: 409 });
    }
    console.error("Patient registration failed unexpectedly.");
    return NextResponse.json(
      { error: "Failed to register account. Please try again." },
      { status: 500 }
    );
  }
}
