import { InputError, positiveId } from "@/lib/validation";
import { attachmentResponse } from "@/lib/attachment";
import { auditEvent } from "@/lib/security";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const recordId = positiveId(id);
    if (!Number.isFinite(recordId)) {
      return NextResponse.json({ error: "Invalid record id." }, { status: 400 });
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT attachment_name, attachment_mime, attachment_data
       FROM clinic.medical_records
       WHERE id = ? AND patient_id = ?
       LIMIT 1`,
      [recordId, patient.id]
    );

    if (rows.length === 0 || !rows[0].attachment_data) {
      return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    }

    await auditEvent({ actorId: patient.id, action: "attachment.download", resourceType: "medical_record", resourceId: recordId });
    const mime = String(rows[0].attachment_mime || "application/octet-stream");
    return attachmentResponse(String(rows[0].attachment_data), mime, String(rows[0].attachment_name || `medical-record-${recordId}`));
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[patient attachment]");
    return NextResponse.json({ error: "Failed to download attachment." }, { status: 500 });
  }
}
