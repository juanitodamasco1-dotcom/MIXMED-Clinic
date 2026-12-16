import { InputError, readJson, positiveId, text } from "@/lib/validation";
import { auditEvent } from "@/lib/security";
import { DEPARTMENTS, appointmentSchedule } from "@/lib/validation";
import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "@/lib/db";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJson(request);
    const appointmentDate = text(body.appointmentDate, "Appointment date", 10, true);
    const appointmentTime = text(body.appointmentTime, "Appointment time", 5, true);
    const department = text(body.department ?? "General Consultation", "Department", 80, true);
    const reason = text(body.reason, "Reason", 255) || null;
    appointmentSchedule(appointmentDate, appointmentTime);
    if (!DEPARTMENTS.has(department)) throw new InputError("Please select a valid department.");

    if (!appointmentDate || !appointmentTime) {
      return NextResponse.json(
        { error: "Please select both an appointment date and preferred time." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      // Serialize requests per patient so concurrent submissions cannot bypass the duplicate check.
      await connection.query("SELECT id FROM clinic.users WHERE id = ? FOR UPDATE", [patient.id]);
      const [conflict] = await connection.query<RowDataPacket[]>(
        `SELECT id FROM clinic.appointments
         WHERE patient_id = ?
           AND appointment_date = ?
           AND appointment_time = ?
           AND status IN ('Pending', 'Accepted')
         LIMIT 1`,
        [patient.id, appointmentDate, appointmentTime]
      );

      if (conflict.length > 0) {
        await connection.rollback();
        return NextResponse.json(
          { error: "You already have an active appointment request at this date and time." },
          { status: 409 }
        );
      }

      const [insert] = await connection.execute<ResultSetHeader>(
        `INSERT INTO clinic.appointments
          (patient_id, appointment_date, appointment_time, department, reason, status)
         VALUES (?, ?, ?, ?, ?, 'Pending')`,
        [patient.id, appointmentDate, appointmentTime, department, reason]
      );

      await connection.execute(
        "UPDATE clinic.users SET last_seen_appointments_at = CURRENT_TIMESTAMP WHERE id = ?",
        [patient.id]
      );

      await auditEvent({ actorId: patient.id, action: "appointment.create", resourceType: "appointment", resourceId: insert.insertId }, connection);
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
    console.error("[patient book appointment]");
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

    const body = await readJson(request);
    const appointmentId = positiveId(body?.id);
    const action = String(body?.action ?? "");

    if (!Number.isFinite(appointmentId) || !["cancel", "approve", "decline"].includes(action)) {
      return NextResponse.json({ error: "Invalid appointment action." }, { status: 400 });
    }

    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query("SELECT id FROM clinic.users WHERE id = ? FOR UPDATE", [patient.id]);
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT suggested_date, suggested_time FROM clinic.appointments WHERE id = ? AND patient_id = ? AND status = 'Pending' FOR UPDATE", [appointmentId, patient.id]
      );
      const proposal = rows[0];
      if (!proposal || (action !== "cancel" && (!proposal.suggested_date || body.suggestedDate !== String(proposal.suggested_date) || body.suggestedTime !== String(proposal.suggested_time)))) {
        throw new InputError("This suggestion has changed. Refresh your appointments.", 409);
      }
      if (action === "approve") {
        appointmentSchedule(String(proposal.suggested_date), String(proposal.suggested_time));
        const [conflicts] = await connection.query<RowDataPacket[]>(
          "SELECT id FROM clinic.appointments WHERE patient_id = ? AND id <> ? AND appointment_date = ? AND appointment_time = ? AND status IN ('Pending', 'Accepted') LIMIT 1",
          [patient.id, appointmentId, proposal.suggested_date, proposal.suggested_time]
        );
        if (conflicts.length) throw new InputError("You already have an active appointment at this suggested time.", 409);
      }
      const [res] = await connection.execute<ResultSetHeader>(
        action === "approve"
          ? `UPDATE clinic.appointments SET appointment_date = suggested_date, appointment_time = suggested_time, suggested_date = NULL, suggested_time = NULL, status = 'Accepted' WHERE id = ? AND patient_id = ? AND status = 'Pending'`
          : `UPDATE clinic.appointments SET suggested_date = NULL, suggested_time = NULL, status = ? WHERE id = ? AND patient_id = ? AND status = 'Pending'`,
        action === "approve" ? [appointmentId, patient.id] : [action === "cancel" ? "Cancelled" : "Pending", appointmentId, patient.id]
      );

      if (res.affectedRows === 0) {
        await connection.rollback();
        return NextResponse.json(
          { error: "Only pending appointments can be cancelled." },
          { status: 400 }
        );
      }

      await connection.execute(
        "UPDATE clinic.users SET last_seen_appointments_at = CURRENT_TIMESTAMP WHERE id = ?",
        [patient.id]
      );

      await auditEvent({ actorId: patient.id, action: `appointment.${action}`, resourceType: "appointment", resourceId: appointmentId }, connection);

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
    console.error("[patient cancel appointment]");
    return NextResponse.json({ error: "Failed to cancel appointment." }, { status: 500 });
  }
}
