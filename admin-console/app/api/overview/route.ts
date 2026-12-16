import { NextResponse } from "next/server";
import { manilaDate } from "@/lib/validation";
import type { RowDataPacket } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type {
  AdminOverviewPayload,
  AnnouncementCategory,
  AnnouncementItem,
  AppointmentItem,
  AppointmentStatus,
  MedicalRecordItem,
  PatientSummary,
} from "@/types/clinic";

export async function GET() {
  try {
    const staff = await getAuthenticatedStaff();

    if (!staff) {
      return NextResponse.json(
        { authenticated: false },
        { status: 401 }
      );
    }

    const { pool } = await getDb();
    const [apptRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         ap.id,
         ap.patient_id,
         ap.appointment_date,
         ap.appointment_time,
         ap.department,
         ap.reason,
         ap.status,
         ap.decline_reason, ap.suggested_date, ap.suggested_time,
         pt.full_name AS patient_name,
         pt.gender AS patient_gender,
         pt.age AS patient_age,
         pt.phone AS patient_phone,
         st.full_name AS handled_by_name
       FROM clinic.appointments ap
       INNER JOIN clinic.users pt ON pt.id = ap.patient_id
       LEFT JOIN clinic.users st ON st.id = ap.handled_by
       ORDER BY
         CASE ap.status
           WHEN 'Pending' THEN 0
           WHEN 'Accepted' THEN 1
           WHEN 'Done' THEN 2
           WHEN 'Declined' THEN 3
           ELSE 4
         END,
         ap.appointment_date ASC,
         ap.appointment_time ASC,
         ap.id DESC`
    );

    const [annRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         a.id,
         a.title,
         a.category,
         a.is_pinned,
         a.body,
         a.posted_date,
         u.full_name AS author_name
       FROM clinic.announcements a
       LEFT JOIN clinic.users u ON u.id = a.author_id
       ORDER BY a.is_pinned DESC, a.created_at DESC, a.id DESC`
    );

    const [patientRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         u.id,
         u.full_name,
         u.birthdate,
         u.age,
         u.gender,
         u.phone,
         u.address,
         u.blood_type,
         u.allergies,
         (SELECT COUNT(*) FROM clinic.appointments ap WHERE ap.patient_id = u.id) AS appointment_count,
         (SELECT COUNT(*) FROM clinic.medical_records mr WHERE mr.patient_id = u.id) AS record_count
       FROM clinic.users u
       WHERE u.role = 'patient'
       ORDER BY u.full_name ASC`
    );

    const [recRows] = await pool.query<RowDataPacket[]>(
      `SELECT
         mr.id,
         mr.patient_id,
         mr.diagnosis,
         mr.clinical_notes,
         mr.prescription,
         mr.vitals_bp,
         mr.vitals_temp,
         mr.vitals_weight,
         (mr.attachment_data IS NOT NULL AND mr.attachment_data <> '') AS has_attachment,
         mr.logged_at,
         pt.full_name AS patient_name
       FROM clinic.medical_records mr
       INNER JOIN clinic.users pt ON pt.id = mr.patient_id
       ORDER BY mr.logged_at DESC, mr.id DESC`
    );

    const todayStr = manilaDate();

    const appointments: AppointmentItem[] = apptRows.map((r) => ({
      id: Number(r.id),
      patientId: Number(r.patient_id),
      patientName: String(r.patient_name),
      patientGender: r.patient_gender ? String(r.patient_gender) : null,
      patientAge: r.patient_age !== null && r.patient_age !== undefined ? Number(r.patient_age) : null,
      patientPhone: r.patient_phone ? String(r.patient_phone) : null,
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

    const announcements: AnnouncementItem[] = annRows.map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      category: String(r.category) as AnnouncementCategory,
      isPinned: Boolean(r.is_pinned),
      body: String(r.body),
      postedDate: String(r.posted_date),
      authorName: r.author_name ? String(r.author_name) : "MixMed Staff",
    }));

    const patients: PatientSummary[] = patientRows.map((r) => ({
      id: Number(r.id),
      fullName: String(r.full_name),
      birthdate: r.birthdate ? String(r.birthdate) : null,
      age: r.age !== null && r.age !== undefined ? Number(r.age) : null,
      gender: r.gender ? String(r.gender) : null,
      phone: r.phone ? String(r.phone) : null,
      address: r.address ? String(r.address) : null,
      bloodType: r.blood_type ? String(r.blood_type) : null,
      allergies: r.allergies ? String(r.allergies) : null,
      appointmentCount: Number(r.appointment_count ?? 0),
      recordCount: Number(r.record_count ?? 0),
    }));

    const records: MedicalRecordItem[] = recRows.map((r) => ({
      id: Number(r.id),
      patientId: Number(r.patient_id),
      patientName: String(r.patient_name),
      diagnosis: r.diagnosis ? String(r.diagnosis) : null,
      clinicalNotes: r.clinical_notes ? String(r.clinical_notes) : null,
      prescription: r.prescription ? String(r.prescription) : null,
      vitalsBp: r.vitals_bp ? String(r.vitals_bp) : null,
      vitalsTemp: r.vitals_temp ? String(r.vitals_temp) : null,
      vitalsWeight: r.vitals_weight ? String(r.vitals_weight) : null,
      hasAttachment: Boolean(r.has_attachment),
      loggedAt: String(r.logged_at),
    }));

    const payload: AdminOverviewPayload = {
      staff,
      stats: {
        pendingAppointments: appointments.filter((a) => a.status === "Pending").length,
        acceptedToday: appointments.filter(
          (a) => a.appointmentDate === todayStr && (a.status === "Accepted" || a.status === "Done")
        ).length,
        totalPatients: patients.length,
        totalRecords: records.length,
        totalAnnouncements: announcements.length,
      },
      appointments,
      announcements,
      patients,
      records,
    };

    return NextResponse.json({ authenticated: true, ...payload });
  } catch {
    console.error("[admin overview]");
    return NextResponse.json(
      { error: "Unable to load staff console data at this time." },
      { status: 500 }
    );
  }
}
