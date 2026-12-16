import { InputError, readJson, positiveId } from "@/lib/validation";
import type { ResultSetHeader } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import { NextResponse } from "next/server";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";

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
    const annId = positiveId(id);
    if (!Number.isFinite(annId)) {
      return NextResponse.json({ error: "Invalid announcement ID." }, { status: 400 });
    }

    const body = await readJson(request);
    if (typeof body.isPinned !== "boolean") throw new InputError("Invalid pinned flag.");
    const isPinned = body.isPinned ? 1 : 0;

    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>(
        "UPDATE clinic.announcements SET is_pinned = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [isPinned, annId]
      );
      if (!result.affectedRows) throw new InputError("Announcement not found.", 404);
      await auditEvent({ actorId: staff.id, action: "announcement.pin", resourceType: "announcement", resourceId: annId }, connection);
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
    console.error("[admin patch announcement]");
    return NextResponse.json({ error: "Failed to update announcement." }, { status: 500 });
  }
}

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
    const annId = positiveId(id);
    if (!Number.isFinite(annId)) {
      return NextResponse.json({ error: "Invalid announcement ID." }, { status: 400 });
    }

    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>("DELETE FROM clinic.announcements WHERE id = ?", [annId]);
      if (!result.affectedRows) throw new InputError("Announcement not found.", 404);
      await auditEvent({ actorId: staff.id, action: "announcement.delete", resourceType: "announcement", resourceId: annId }, connection);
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
    console.error("[admin delete announcement]");
    return NextResponse.json({ error: "Failed to delete announcement." }, { status: 500 });
  }
}
