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
    const annId = Number.parseInt(id, 10);
    if (!Number.isFinite(annId)) {
      return NextResponse.json({ error: "Invalid announcement ID." }, { status: 400 });
    }

    const body = await request.json();
    const isPinned = body?.isPinned ? 1 : 0;

    const { pool } = await getDb();
    await pool.execute(
      "UPDATE announcements SET is_pinned = ?, updated_at = NOW() WHERE id = ?",
      [isPinned, annId]
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin patch announcement]", err);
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
    const annId = Number.parseInt(id, 10);
    if (!Number.isFinite(annId)) {
      return NextResponse.json({ error: "Invalid announcement ID." }, { status: 400 });
    }

    const { pool } = await getDb();
    await pool.execute("DELETE FROM announcements WHERE id = ?", [annId]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin delete announcement]", err);
    return NextResponse.json({ error: "Failed to delete announcement." }, { status: 500 });
  }
}
