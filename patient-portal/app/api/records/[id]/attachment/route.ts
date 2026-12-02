import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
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
    const recordId = Number.parseInt(id, 10);
    if (!Number.isFinite(recordId)) {
      return NextResponse.json({ error: "Invalid record id." }, { status: 400 });
    }

    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT attachment_name, attachment_mime, attachment_data
       FROM medical_records
       WHERE id = ? AND patient_id = ?
       LIMIT 1`,
      [recordId, patient.id]
    );

    if (rows.length === 0 || !rows[0].attachment_data) {
      return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    }

    const raw = String(rows[0].attachment_data);
    const fileName = String(rows[0].attachment_name || `medical-record-${recordId}`).replace(
      /["\r\n]/g,
      ""
    );
    let mime = String(rows[0].attachment_mime || "application/octet-stream");
    let base64 = raw;

    const match = /^data:([^;]+);base64,(.+)$/s.exec(raw);
    if (match) {
      mime = match[1];
      base64 = match[2];
    }

    const bytes = Buffer.from(base64, "base64");
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(bytes.byteLength),
      },
    });
  } catch (err) {
    console.error("[patient attachment]", err);
    return NextResponse.json({ error: "Failed to download attachment." }, { status: 500 });
  }
}
