import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";

const MAX_ATTACHMENT_BYTES = 500 * 1024; // 500 KB

export async function POST(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const patientId = Number(body?.patientId);
    const appointmentId = body?.appointmentId ? Number(body.appointmentId) : null;
    const diagnosis = String(body?.diagnosis ?? "").trim() || null;
    const clinicalNotes = String(body?.clinicalNotes ?? "").trim() || null;
    const prescription = String(body?.prescription ?? "").trim() || null;
    const vitalsBp = String(body?.vitalsBp ?? "").trim() || null;
    const vitalsTemp = String(body?.vitalsTemp ?? "").trim() || null;
    const vitalsWeight = String(body?.vitalsWeight ?? "").trim() || null;
    const attachmentName = String(body?.attachmentName ?? "").trim() || null;
    const attachmentMime = String(body?.attachmentMime ?? "").trim() || null;
    const attachmentData = String(body?.attachmentData ?? "").trim() || null;

    if (!Number.isFinite(patientId) || patientId <= 0) {
      return NextResponse.json({ error: "Please select a valid patient." }, { status: 400 });
    }

    if (!diagnosis && !clinicalNotes && !prescription && !attachmentData) {
      return NextResponse.json(
        { error: "Please enter clinical findings, a diagnosis, a prescription, or attach a file." },
        { status: 400 }
      );
    }

    if (attachmentData) {
      const base64Part = attachmentData.includes(",")
        ? attachmentData.split(",")[1] ?? ""
        : attachmentData;
      const estimatedBytes = Math.ceil((base64Part.length * 3) / 4);
      if (estimatedBytes > MAX_ATTACHMENT_BYTES) {
        return NextResponse.json(
          { error: "Attachment exceeds the 500 KB maximum file size." },
          { status: 400 }
        );
      }
    }

    const { pool } = await getDb();
    const [ptRows] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM users WHERE id = ? AND role = 'patient' LIMIT 1",
      [patientId]
    );
    if (ptRows.length === 0) {
      return NextResponse.json({ error: "Selected patient record not found." }, { status: 404 });
    }

    await pool.execute(
      `INSERT INTO medical_records
        (patient_id, staff_id, appointment_id, diagnosis, clinical_notes, prescription,
         vitals_bp, vitals_temp, vitals_weight, attachment_name, attachment_mime, attachment_data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        patientId,
        staff.id,
        appointmentId,
        diagnosis,
        clinicalNotes,
        prescription,
        vitalsBp,
        vitalsTemp,
        vitalsWeight,
        attachmentData ? attachmentName : null,
        attachmentData ? attachmentMime : null,
        attachmentData,
      ]
    );

    if (appointmentId && body?.markAppointmentDone) {
      await pool.execute(
        "UPDATE appointments SET status = 'Done', handled_by = ?, updated_at = NOW() WHERE id = ?",
        [staff.id, appointmentId]
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin create record]", err);
    return NextResponse.json(
      { error: "Failed to save medical record." },
      { status: 500 }
    );
  }
}
