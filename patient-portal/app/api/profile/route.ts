import { InputError, readJson, text, dateOnly, manilaDate } from "@/lib/validation";
import { auditEvent } from "@/lib/security";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { calculateAgeFromBirthdate } from "@/lib/password";

export async function PATCH(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJson(request);
    const fullName = text(body.fullName, "Full name", 120, true);
    const gender = text(body.gender ?? "Male", "Gender", 24);
    const birthdate = text(body.birthdate, "Birthdate", 10) || null;
    const phone = text(body.phone, "Phone", 32) || null;
    const address = text(body.address, "Address", 2000);
    const bloodType = text(body.bloodType, "Blood type", 8) || null;
    const allergies = text(body.allergies, "Allergies", 255) || null;
    if (birthdate && dateOnly(birthdate, "birthdate") > manilaDate()) throw new InputError("Birthdate cannot be in the future.");
    if (bloodType && !new Set(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).has(bloodType)) throw new InputError("Invalid blood type.");

    if (!fullName) {
      return NextResponse.json({ error: "Full name cannot be blank." }, { status: 400 });
    }

    const { pool } = await getDb();
    const [dupRows] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM clinic.users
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

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE clinic.users
         SET full_name = ?, gender = ?, birthdate = ?, age = ?, phone = ?, address = ?, blood_type = ?, allergies = ?
         WHERE id = ? AND role = 'patient'`,
        [fullName, gender, birthdate, age, phone, address, bloodType, allergies, patient.id]
      );

      await auditEvent({ actorId: patient.id, action: "profile.update", resourceType: "user", resourceId: patient.id }, connection);
      await connection.commit();
      return NextResponse.json({ ok: true });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[patient update profile]");
    return NextResponse.json(
      { error: "Failed to save profile changes." },
      { status: 500 }
    );
  }
}
