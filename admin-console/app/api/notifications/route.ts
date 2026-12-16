import { NextResponse } from "next/server";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb, type RowDataPacket } from "@/lib/db";
import { auditEvent } from "@/lib/security";
import { InputError, readJson } from "@/lib/validation";

export async function GET() {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { pool } = await getDb();
    const [rows] = await pool.query<RowDataPacket[]>(
      `WITH events AS (
         SELECT 'patient-' || id AS id, 'patient.register' AS action,
                full_name AS actor_name, id::text AS resource_id, created_at
         FROM clinic.users WHERE role = 'patient'
         UNION ALL
         SELECT 'event-' || a.id, a.action, u.full_name, a.resource_id, a.created_at
         FROM clinic.notification_events a JOIN clinic.users u ON u.id = a.actor_id
         WHERE a.action IN ('appointment.create','appointment.cancel','appointment.approve',
           'appointment.decline','appointment.suggest','appointment.status','appointment.complete',
           'record.create','announcement.create') AND a.actor_id <> ?
       ), last_read AS (
         SELECT COALESCE(MAX(resource_id::timestamptz), '1970-01-01'::timestamptz) AS at
         FROM clinic.notification_events WHERE actor_id = ? AND action = 'notification.read' AND resource_type = 'staff'
       )
       SELECT e.*, e.created_at::text AS cursor, e.created_at > r.at AS unread,
         COUNT(*) FILTER (WHERE e.created_at > r.at) OVER () AS unread_count
       FROM events e CROSS JOIN last_read r
       ORDER BY e.created_at DESC, e.id DESC LIMIT 50`, [staff.id, staff.id]
    );
    return NextResponse.json({
      unreadCount: Number(rows[0]?.unread_count ?? 0),
      readThrough: rows[0]?.cursor ? String(rows[0].cursor) : null,
      notifications: rows.map(row => ({
        id: String(row.id), action: String(row.action), actorName: String(row.actor_name),
        resourceId: String(row.resource_id), createdAt: new Date(String(row.created_at)).toISOString(), unread: Boolean(row.unread),
      })),
    });
  } catch {
    console.error("[staff notifications]");
    return NextResponse.json({ error: "Unable to load notifications." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const staff = await getAuthenticatedStaff();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await readJson(request);
    const readThrough = typeof body.readThrough === "string" ? new Date(body.readThrough) : new Date(NaN);
    if (!Number.isFinite(readThrough.getTime())) {
      throw new InputError("Invalid notification timestamp.");
    }
    const { pool } = await getDb();
    const [cursor] = await pool.query<RowDataPacket[]>(
      "SELECT ?::timestamptz::text AS read_through WHERE ?::timestamptz <= clock_timestamp()",
      [body.readThrough, body.readThrough]
    );
    if (!cursor.length) throw new InputError("Invalid notification timestamp.");
    // A timestamp watermark keeps new events unread even when they arrive while the menu is open.
    await auditEvent({ actorId: staff.id, action: "notification.read", resourceType: "staff", resourceId: String(cursor[0].read_through) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Unable to mark notifications read." }, { status: 500 });
  }
}
