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

export interface PatientProfile {
  id: number;
  fullName: string;
  birthdate: string | null;
  age: number | null;
  gender: string | null;
  phone: string | null;
  address: string | null;
  bloodType: string | null;
  allergies: string | null;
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
  appointmentDate: string;
  appointmentTime: string;
  department: string;
  reason: string | null;
  status: AppointmentStatus;
  declineReason: string | null;
  handledByName: string | null;
}

export interface MedicalRecordItem {
  id: number;
  staffName: string | null;
  diagnosis: string | null;
  clinicalNotes: string | null;
  prescription: string | null;
  vitalsBp: string | null;
  vitalsTemp: string | null;
  vitalsWeight: string | null;
  attachmentName: string | null;
  hasAttachment: boolean;
  loggedAt: string;
}

export interface PatientDashboardPayload {
  user: PatientProfile;
  badges: {
    announcements: number;
    appointments: number;
    records: number;
  };
  announcements: AnnouncementItem[];
  appointments: AppointmentItem[];
  records: MedicalRecordItem[];
  dbInfo: {
    host: string;
    port: number;
    database: string;
  };
}
