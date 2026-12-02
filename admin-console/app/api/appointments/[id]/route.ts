import { NextResponse } from "next/server";
import type { ResultSetHeader } from "mysql2/promise";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";

const ALLOWED_STATUSES = new Set(["Pending", "Accepted", "Declined", "Done", "Cancelled"]);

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
    const apptId = Number.parseInt(id, 10);
    if (!Number.isFinite(apptId)) {
      return NextResponse.json({ error: "Invalid appointment ID." }, { status: 400 });
    }

    const body = await request.json();
    const status = String(body?.status ?? "").trim();
    const declineReason =
      status === "Declined" ? String(body?.declineReason ?? "").trim() || "Schedule unavailable" : null;

    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: "Invalid appointment status." }, { status: 400 });
    }

    const { pool } = await getDb();
    const [res] = await pool.execute<ResultSetHeader>(
      `UPDATE appointments
       SET status = ?, decline_reason = ?, handled_by = ?, updated_at = NOW()
       WHERE id = ?`,
      [status, declineReason, staff.id, apptId]
    );

    if (res.affectedRows === 0) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin patch appointment]", err);
    return NextResponse.json(
      { error: "Failed to update appointment status." },
      { status: 500 }
    );
  }
}
