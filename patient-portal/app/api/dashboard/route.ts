import { NextResponse } from "next/server";
import type { RowDataPacket } from "@/lib/db";
import { getAuthenticatedPatient } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type {
  AnnouncementCategory,
  AnnouncementItem,
  AppointmentItem,
  AppointmentStatus,
  MedicalRecordItem,
  PatientDashboardPayload,
} from "@/types/clinic";

export async function GET() {
  try {
    const patient = await getAuthenticatedPatient();

    if (!patient) {
      return NextResponse.json(
        { authenticated: false },
        { status: 401 }
      );
    }

    const seenAnn = patient.lastSeenAnnouncementsAt ?? "1970-01-01 00:00:00";
    const seenAppt = patient.lastSeenAppointmentsAt ?? "1970-01-01 00:00:00";
    const seenRec = patient.lastSeenRecordsAt ?? "1970-01-01 00:00:00";

    const { pool } = await getDb();
    const [annRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         a.id,
         a.title,
         a.category,
         a.is_pinned,
         a.body,
         a.posted_date,
         u.full_name AS author_name,
         (a.updated_at > ?) AS is_unread
       FROM clinic.announcements a
       LEFT JOIN clinic.users u ON u.id = a.author_id
       ORDER BY a.is_pinned DESC, a.created_at DESC, a.id DESC`,
      [seenAnn]
    );

    const [apptRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         ap.id,
         ap.appointment_date,
         ap.appointment_time,
         ap.department,
         ap.reason,
         ap.status,
         ap.decline_reason, ap.suggested_date, ap.suggested_time,
         st.full_name AS handled_by_name,
         (ap.updated_at > ?) AS is_unread
       FROM clinic.appointments ap
       LEFT JOIN clinic.users st ON st.id = ap.handled_by
       WHERE ap.patient_id = ?
       ORDER BY ap.appointment_date DESC, ap.appointment_time DESC, ap.id DESC`,
      [seenAppt, patient.id]
    );

    const [recRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         mr.id,
         mr.diagnosis,
         mr.clinical_notes,
         mr.prescription,
         mr.vitals_bp,
         mr.vitals_temp,
         mr.vitals_weight,
         mr.attachment_name,
         (mr.attachment_data IS NOT NULL AND mr.attachment_data <> '') AS has_attachment,
         mr.logged_at,
         st.full_name AS staff_name,
         (mr.updated_at > ?) AS is_unread
       FROM clinic.medical_records mr
       LEFT JOIN clinic.users st ON st.id = mr.staff_id
       WHERE mr.patient_id = ?
       ORDER BY mr.logged_at DESC, mr.id DESC`,
      [seenRec, patient.id]
    );

    const announcements: AnnouncementItem[] = annRows.map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      category: String(r.category) as AnnouncementCategory,
      isPinned: Boolean(r.is_pinned),
      body: String(r.body),
      postedDate: String(r.posted_date),
      authorName: r.author_name ? String(r.author_name) : "MixMed Staff",
    }));

    const appointments: AppointmentItem[] = apptRows.map((r) => ({
      id: Number(r.id),
      appointmentDate: String(r.appointment_date),
      appointmentTime: String(r.appointment_time),
      department: String(r.department),
      reason: r.reason ? String(r.reason) : null,
      status: String(r.status) as AppointmentStatus,
      suggestedDate: r.suggested_date ? String(r.suggested_date) : null,
      suggestedTime: r.suggested_time ? String(r.suggested_time) : null,
      declineReason: r.decline_reason ? String(r.decline_reason) : null,
      handledByName: r.handled_by_name ? String(r.handled_by_name) : null,
    }));

    const records: MedicalRecordItem[] = recRows.map((r) => ({
      id: Number(r.id),
      staffName: r.staff_name ? String(r.staff_name) : "MixMed Physician",
      diagnosis: r.diagnosis ? String(r.diagnosis) : null,
      clinicalNotes: r.clinical_notes ? String(r.clinical_notes) : null,
      prescription: r.prescription ? String(r.prescription) : null,
      vitalsBp: r.vitals_bp ? String(r.vitals_bp) : null,
      vitalsTemp: r.vitals_temp ? String(r.vitals_temp) : null,
      vitalsWeight: r.vitals_weight ? String(r.vitals_weight) : null,
      attachmentName: r.attachment_name ? String(r.attachment_name) : null,
      hasAttachment: Boolean(r.has_attachment),
      loggedAt: String(r.logged_at),
    }));

    const payload: PatientDashboardPayload = {
      user: {
        id: patient.id,
        fullName: patient.fullName,
        birthdate: patient.birthdate,
        age: patient.age,
        gender: patient.gender,
        phone: patient.phone,
        address: patient.address,
        bloodType: patient.bloodType,
        allergies: patient.allergies,
      },
      badges: {
        announcements: annRows.filter((r) => Boolean(r.is_unread)).length,
        appointments: apptRows.filter((r) => Boolean(r.is_unread)).length,
        records: recRows.filter((r) => Boolean(r.is_unread)).length,
      },
      announcements,
      appointments,
      records,
    };

    return NextResponse.json({ authenticated: true, ...payload });
  } catch {
    console.error("[patient dashboard]");
    return NextResponse.json(
      { error: "Unable to load patient dashboard at this time." },
      { status: 500 }
    );
  }
}
