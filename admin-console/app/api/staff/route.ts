import { readJson, InputError, emailAddress } from "@/lib/validation";
import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "@/lib/db";
import { createAdminSession, getAuthenticatedStaff, replacePasswordAndRevokeSessions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword, isValidNewPassword, MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";

import { auditEvent, enforceRateLimit } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!staff.canManageStaff) {
      return NextResponse.json({ error: "Only an authorized account manager can create staff accounts." }, { status: 403 });
    }
    const limited = await enforceRateLimit(request, "staff-create", String(staff.id));
    if (limited) return limited;

    const body = await readJson(request);
    const email = emailAddress(body.email);
    const fullName = String(body?.fullName ?? "").trim();
    const staffTitle = String(body?.staffTitle ?? "Clinic Physician").trim() || "Clinic Staff";
    const password = String(body?.password ?? "");

    if (!fullName || fullName.length > 120 || staffTitle.length > 80 || !isValidNewPassword(password)) {
      return NextResponse.json(
        { error: "Enter a staff name (up to 120 characters), title (up to 80), and a password of 12 to 128 characters." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM clinic.users WHERE LOWER(email) = ? AND role = 'admin' LIMIT 1",
      [email]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: "A staff account with that email address already exists." },
        { status: 409 }
      );
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [created] = await connection.execute<ResultSetHeader>(
        `INSERT INTO clinic.users (full_name, email, password_hash, role, staff_title)
         VALUES (?, ?, ?, 'admin', ?)`,
        [fullName, email, hashPassword(password), staffTitle]
      );
      await auditEvent({ actorId: staff.id, action: "staff.create", resourceType: "user", resourceId: created.insertId }, connection);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505" && "constraint" in error && error.constraint === "uq_users_email_role") return NextResponse.json({ error: "A staff account with that email address already exists." }, { status: 409 });
    console.error("Staff account creation failed unexpectedly.");
    return NextResponse.json({ error: "Failed to create staff account." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limited = await enforceRateLimit(request, "admin-password", String(staff.id));
    if (limited) return limited;

    const body = await readJson(request);
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "");

    if (!currentPassword || currentPassword.length > MAX_PASSWORD_LENGTH || !isValidNewPassword(newPassword)) {
      return NextResponse.json(
        { error: "Provide your current password and a new password of 12 to 128 characters." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT password_hash FROM clinic.users WHERE id = ? AND role = 'admin' LIMIT 1",
      [staff.id]
    );

    if (rows.length === 0 || !verifyPassword(currentPassword, String(rows[0].password_hash))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }

    const newHash = hashPassword(newPassword);
    const changed = await replacePasswordAndRevokeSessions(staff.id, String(rows[0].password_hash), newHash);
    if (!changed) {
      return NextResponse.json({ error: "Your password changed during this request. Please sign in again." }, { status: 409 });
    }
    await createAdminSession(staff.id, newHash);

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Staff password update failed unexpectedly.");
    return NextResponse.json({ error: "Failed to update password." }, { status: 500 });
  }
}
