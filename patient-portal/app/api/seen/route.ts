import { readJson, InputError } from "@/lib/validation";
import { NextResponse } from "next/server";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJson(request);
    const section = String(body?.section ?? "");
    const { pool } = await getDb();

    if (section === "announcements") {
      await pool.execute(
        "UPDATE clinic.users SET last_seen_announcements_at = CURRENT_TIMESTAMP WHERE id = ?",
        [patient.id]
      );
    } else if (section === "appointments") {
      await pool.execute(
        "UPDATE clinic.users SET last_seen_appointments_at = CURRENT_TIMESTAMP WHERE id = ?",
        [patient.id]
      );
    } else if (section === "records") {
      await pool.execute(
        "UPDATE clinic.users SET last_seen_records_at = CURRENT_TIMESTAMP WHERE id = ?",
        [patient.id]
      );
    } else {
      return NextResponse.json({ error: "Unknown section" }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[patient seen]");
    return NextResponse.json({ error: "Failed to update badge status." }, { status: 500 });
  }
}
