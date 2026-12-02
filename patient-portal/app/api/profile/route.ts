import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { calculateAgeFromBirthdate } from "@/lib/password";

export async function PATCH(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const fullName = String(body?.fullName ?? "").trim();
    const gender = String(body?.gender ?? "Male").trim();
    const birthdate = String(body?.birthdate ?? "").trim() || null;
    const phone = String(body?.phone ?? "").trim() || null;
    const address = String(body?.address ?? "").trim();
    const bloodType = String(body?.bloodType ?? "").trim() || null;
    const allergies = String(body?.allergies ?? "").trim() || null;

    if (!fullName) {
      return NextResponse.json({ error: "Full name cannot be blank." }, { status: 400 });
    }

    const { pool } = await getDb();
    const [dupRows] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM users
       WHERE LOWER(full_name) = LOWER(?) AND role = 'patient' AND id <> ?
       LIMIT 1`,
      [fullName, patient.id]
    );

    if (dupRows.length > 0) {
      return NextResponse.json(
        { error: "That patient name is already taken by another account." },
        { status: 409 }
      );
    }

    const age = calculateAgeFromBirthdate(birthdate);

    await pool.execute(
      `UPDATE users
       SET full_name = ?, gender = ?, birthdate = ?, age = ?, phone = ?, address = ?, blood_type = ?, allergies = ?
       WHERE id = ? AND role = 'patient'`,
      [fullName, gender, birthdate, age, phone, address, bloodType, allergies, patient.id]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[patient update profile]", err);
    return NextResponse.json(
      { error: "Failed to save profile changes." },
      { status: 500 }
    );
  }
}
