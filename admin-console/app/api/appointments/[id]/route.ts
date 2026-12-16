import { InputError, readJson, positiveId, text, appointmentSchedule } from "@/lib/validation";
import { auditEvent } from "@/lib/security";
import { NextResponse } from "next/server";
import type { ResultSetHeader } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";

const ALLOWED_STATUSES = new Set(["Pending", "Accepted", "Done", "Cancelled"]);

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const apptId = positiveId(id);
    if (!Number.isFinite(apptId)) {
      return NextResponse.json({ error: "Invalid appointment ID." }, { status: 400 });
    }

    const body = await readJson(request);
    const status = text(body.status, "Status", 12, true);
    const suggesting = body.action === "suggest";
    const suggestedDate = suggesting ? text(body.suggestedDate, "Suggested date", 10, true) : null;
    const suggestedTime = suggesting ? text(body.suggestedTime, "Suggested time", 5, true) : null;
    if (suggesting) appointmentSchedule(suggestedDate!, suggestedTime!);

    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: "Invalid appointment status." }, { status: 400 });
    }

    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [res] = await connection.execute<ResultSetHeader>(
        suggesting
          ? `UPDATE clinic.appointments SET suggested_date = ?, suggested_time = ?, handled_by = ?, decline_reason = NULL WHERE id = ? AND status = 'Pending'`
          : `UPDATE clinic.appointments SET status = ?, decline_reason = NULL, handled_by = ? WHERE id = ? AND suggested_date IS NULL AND ((status = 'Pending' AND ? = 'Accepted') OR (status = 'Accepted' AND ? = 'Done'))`,
        suggesting ? [suggestedDate, suggestedTime, staff.id, apptId] : [status, staff.id, apptId, status, status]
      );

      if (res.affectedRows === 0) {
        await connection.rollback();
        return NextResponse.json({ error: "Appointment changed or action is unavailable." }, { status: 409 });
      }

      await auditEvent({ actorId: staff.id, action: suggesting ? "appointment.suggest" : "appointment.status", resourceType: "appointment", resourceId: apptId }, connection);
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
    console.error("[admin patch appointment]");
    return NextResponse.json(
      { error: "Failed to update appointment status." },
      { status: 500 }
    );
  }
}
