import { NextResponse } from "next/server";
import type { RowDataPacket, ResultSetHeader } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import { InputError, readJson, positiveId, text } from "@/lib/validation";
import { attachmentFilename, decodeAttachment } from "@/lib/attachment";

export async function POST(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await readJson(request, 768 * 1024);
    const patientId = positiveId(body.patientId, "patient ID");
    const appointmentId = body.appointmentId === null || body.appointmentId === undefined || body.appointmentId === "" ? null : positiveId(body.appointmentId, "appointment ID");
    if (body.markAppointmentDone !== undefined && typeof body.markAppointmentDone !== "boolean") throw new InputError("Invalid appointment completion flag.");
    if (body.markAppointmentDone && !appointmentId) throw new InputError("Select the linked appointment before marking it complete.");
    const diagnosis = text(body.diagnosis, "Diagnosis", 200) || null;
    const clinicalNotes = text(body.clinicalNotes, "Clinical notes", 15000) || null;
    const prescription = text(body.prescription, "Prescription", 15000) || null;
    const vitalsBp = text(body.vitalsBp, "Blood pressure", 24) || null;
    const vitalsTemp = text(body.vitalsTemp, "Temperature", 24) || null;
    const vitalsWeight = text(body.vitalsWeight, "Weight", 24) || null;
    const attachmentData = text(body.attachmentData, "Attachment", 700000) || null;
    let attachmentName: string | null = null;
    let attachmentMime: string | null = null;
    if (attachmentData) {
      attachmentName = attachmentFilename(body.attachmentName);
      attachmentMime = text(body.attachmentMime, "Attachment type", 100, true);
      decodeAttachment(attachmentData, attachmentMime);
    }
    if (!diagnosis && !clinicalNotes && !prescription && !attachmentData) throw new InputError("Enter clinical findings, a diagnosis, a prescription, or attach a file.");
    if (body.markAppointmentDone && !diagnosis && !clinicalNotes) throw new InputError("Record a diagnosis or session findings before completing the visit.");
    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [patients] = await connection.query<RowDataPacket[]>("SELECT id FROM clinic.users WHERE id = ? AND role = 'patient' LIMIT 1 FOR UPDATE", [patientId]);
      if (!patients.length) throw new InputError("Selected patient record not found.", 404);
      if (appointmentId) {
        const [appointments] = await connection.query<RowDataPacket[]>("SELECT patient_id, status, suggested_date FROM clinic.appointments WHERE id = ? FOR UPDATE", [appointmentId]);
        if (!appointments.length || Number(appointments[0].patient_id) !== patientId) throw new InputError("The linked appointment does not belong to this patient.");
        if (!["Pending", "Accepted", "Done"].includes(String(appointments[0].status))) throw new InputError("Cannot chart a cancelled or declined appointment.");
        if (body.markAppointmentDone && appointments[0].suggested_date) throw new InputError("The patient must approve the suggested schedule before completing this appointment.");
        if (body.markAppointmentDone && !["Pending", "Accepted"].includes(String(appointments[0].status))) throw new InputError("Only an active appointment can be marked complete.");
      }
      const [insert] = await connection.execute<ResultSetHeader>(
        `INSERT INTO clinic.medical_records (patient_id, staff_id, appointment_id, diagnosis, clinical_notes, prescription,
         vitals_bp, vitals_temp, vitals_weight, attachment_name, attachment_mime, attachment_data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [patientId, staff.id, appointmentId, diagnosis, clinicalNotes, prescription, vitalsBp, vitalsTemp, vitalsWeight, attachmentName, attachmentMime, attachmentData]
      );
      if (appointmentId && body.markAppointmentDone) {
        await connection.execute("UPDATE clinic.appointments SET status = 'Done', handled_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND patient_id = ?", [staff.id, appointmentId, patientId]);
        await auditEvent({ actorId: staff.id, action: "appointment.complete", resourceType: "appointment", resourceId: appointmentId }, connection);
      }
      await auditEvent({ actorId: staff.id, action: "record.create", resourceType: "medical_record", resourceId: insert.insertId }, connection);
      await connection.commit();
      return NextResponse.json({ ok: true });
    } catch (err) { await connection.rollback(); throw err; }
    finally { connection.release(); }
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[admin create record] failed");
    return NextResponse.json({ error: "Failed to save medical record." }, { status: 500 });
  }
}
