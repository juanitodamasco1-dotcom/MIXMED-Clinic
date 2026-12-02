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

    const reqBody = await request.json();
    const title = String(reqBody?.title ?? "").trim() || "Clinic Announcement";
    const categoryRaw = String(reqBody?.category ?? "General").trim();
    const category = CATEGORIES.has(categoryRaw) ? categoryRaw : "General";
    const isPinned = reqBody?.isPinned ? 1 : 0;
    const textBody = String(reqBody?.body ?? "").trim();

    if (!textBody) {
      return NextResponse.json(
        { error: "Please write an announcement message first." },
        { status: 400 }
      );
    }

    const { pool } = await getDb();
    await pool.execute(
      `INSERT INTO announcements (author_id, title, category, is_pinned, body, posted_date)
       VALUES (?, ?, ?, ?, ?, CURDATE())`,
      [staff.id, title, category, isPinned, textBody]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin post announcement]", err);
    return NextResponse.json(
      { error: "Failed to publish announcement." },
      { status: 500 }
    );
  }
}
