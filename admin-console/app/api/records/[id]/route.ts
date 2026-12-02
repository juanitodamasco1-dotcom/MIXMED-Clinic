import { NextResponse } from "next/server";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const recordId = Number.parseInt(id, 10);
    if (!Number.isFinite(recordId)) {
      return NextResponse.json({ error: "Invalid record ID." }, { status: 400 });
    }

    const { pool } = await getDb();
    await pool.execute("DELETE FROM medical_records WHERE id = ?", [recordId]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin delete record]", err);
    return NextResponse.json({ error: "Failed to delete medical record." }, { status: 500 });
  }
}
