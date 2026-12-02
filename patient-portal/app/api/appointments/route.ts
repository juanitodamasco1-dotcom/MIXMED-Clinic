import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const appointmentDate = String(body?.appointmentDate ?? "").trim();
    const appointmentTime = String(body?.appointmentTime ?? "").trim();
    const department = String(body?.department ?? "General Consultation").trim() || "General Consultation";
    const reason = String(body?.reason ?? "").trim() || null;

    if (!appointmentDate || !appointmentTime) {
      return NextResponse.json(
        { error: "Please select both an appointment date and preferred time." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();

    const [conflict] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM appointments
       WHERE patient_id = ?
         AND appointment_date = ?
         AND appointment_time = ?
         AND status IN ('Pending', 'Accepted')
       LIMIT 1`,
      [patient.id, appointmentDate, appointmentTime]
    );

    if (conflict.length > 0) {
      return NextResponse.json(
        { error: "You already have an active appointment request at this date and time." },
        { status: 409 }
      );
    }

    await pool.execute(
      `INSERT INTO appointments
        (patient_id, appointment_date, appointment_time, department, reason, status)
       VALUES (?, ?, ?, ?, ?, 'Pending')`,
      [patient.id, appointmentDate, appointmentTime, department, reason]
    );

    await pool.execute(
      "UPDATE users SET last_seen_appointments_at = NOW() WHERE id = ?",
      [patient.id]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[patient book appointment]", err);
    return NextResponse.json(
      { error: "Failed to submit appointment request." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const appointmentId = Number(body?.id);
    const action = String(body?.action ?? "");

    if (!Number.isFinite(appointmentId) || action !== "cancel") {
      return NextResponse.json({ error: "Invalid appointment action." }, { status: 400 });
    }

    const { pool } = await getDb();
    const [res] = await pool.execute<ResultSetHeader>(
      `UPDATE appointments
       SET status = 'Cancelled'
       WHERE id = ? AND patient_id = ? AND status = 'Pending'`,
      [appointmentId, patient.id]
    );

    if (res.affectedRows === 0) {
      return NextResponse.json(
        { error: "Only pending appointments can be cancelled." },
        { status: 400 }
      );
    }

    await pool.execute(
      "UPDATE users SET last_seen_appointments_at = NOW() WHERE id = ?",
      [patient.id]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[patient cancel appointment]", err);
    return NextResponse.json({ error: "Failed to cancel appointment." }, { status: 500 });
  }
}
