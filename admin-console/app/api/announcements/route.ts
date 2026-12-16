import { InputError, readJson, text } from "@/lib/validation";
import type { ResultSetHeader } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import { NextResponse } from "next/server";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";

const CATEGORIES = new Set(["General", "Schedule", "Health Advisory", "Urgent"]);

export async function POST(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const reqBody = await readJson(request);
    const title = text(reqBody.title, "Title", 160) || "Clinic Announcement";
    const category = text(reqBody.category ?? "General", "Category", 30);
    if (!CATEGORIES.has(category)) throw new InputError("Invalid announcement category.");
    if (reqBody.isPinned !== undefined && typeof reqBody.isPinned !== "boolean") throw new InputError("Invalid pinned flag.");
    const isPinned = reqBody.isPinned ? 1 : 0;
    const textBody = text(reqBody.body, "Announcement", 15000, true);

    if (!textBody) {
      return NextResponse.json(
        { error: "Please write an announcement message first." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO clinic.announcements (author_id, title, category, is_pinned, body, posted_date)
         VALUES (?, ?, ?, ?, ?, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date)`,
        [staff.id, title, category, isPinned, textBody]
      );

      await auditEvent({ actorId: staff.id, action: "announcement.create", resourceType: "announcement", resourceId: result.insertId }, connection);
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
    console.error("[admin post announcement]");
    return NextResponse.json(
      { error: "Failed to publish announcement." },
      { status: 500 }
    );
  }
}
