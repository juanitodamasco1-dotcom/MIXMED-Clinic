import { NextResponse } from "next/server";
import type { ResultSetHeader } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import { InputError, positiveId } from "@/lib/validation";

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const recordId = positiveId((await ctx.params).id, "record ID");
    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>("DELETE FROM clinic.medical_records WHERE id = ?", [recordId]);
      if (!result.affectedRows) throw new InputError("Medical record not found.", 404);
      await auditEvent({ actorId: staff.id, action: "record.delete", resourceType: "medical_record", resourceId: recordId }, connection);
      await connection.commit();
      return NextResponse.json({ ok: true });
    } catch (err) { await connection.rollback(); throw err; }
    finally { connection.release(); }
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[admin delete record] failed");
    return NextResponse.json({ error: "Failed to delete medical record." }, { status: 500 });
  }
}
