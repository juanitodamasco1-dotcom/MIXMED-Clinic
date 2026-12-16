export type AppointmentStatus =
  | "Pending"
  | "Accepted"
  | "Declined"
  | "Done"
  | "Cancelled";

export type AnnouncementCategory =
  | "General"
  | "Schedule"
  | "Health Advisory"
  | "Urgent";

export interface StaffProfile {
  canManageStaff: boolean;
  id: number;
  fullName: string;
  staffTitle: string | null;
}

export interface PatientSummary {
  id: number;
  fullName: string;
  birthdate: string | null;
  age: number | null;
  gender: string | null;
  phone: string | null;
  address: string | null;
  bloodType: string | null;
  allergies: string | null;
  appointmentCount: number;
  recordCount: number;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  category: AnnouncementCategory;
  isPinned: boolean;
  body: string;
  postedDate: string;
  authorName: string | null;
}

export interface AppointmentItem {
  id: number;
  patientId: number;
  patientName: string;
  patientGender: string | null;
  patientAge: number | null;
  patientPhone: string | null;
  appointmentDate: string;
  appointmentTime: string;
  department: string;
  reason: string | null;
  status: AppointmentStatus;
  declineReason: string | null;
  suggestedDate: string | null;
  suggestedTime: string | null;
  handledByName: string | null;
}

export interface MedicalRecordItem {
  id: number;
  patientId: number;
  patientName: string;
  diagnosis: string | null;
  clinicalNotes: string | null;
  prescription: string | null;
  vitalsBp: string | null;
  vitalsTemp: string | null;
  vitalsWeight: string | null;
  hasAttachment: boolean;
  loggedAt: string;
}

export interface AdminOverviewPayload {
  staff: StaffProfile;
  stats: {
    pendingAppointments: number;
    acceptedToday: number;
    totalPatients: number;
    totalRecords: number;
    totalAnnouncements: number;
  };
  appointments: AppointmentItem[];
  announcements: AnnouncementItem[];
  patients: PatientSummary[];
  records: MedicalRecordItem[];
}
