"use client";

import PasswordInput from "./PasswordInput";
import NotificationBell from "./NotificationBell";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardPlus,
  Clock,
  Download,
  FileText,
  KeyRound,
  LogOut,
  MapPin,
  Megaphone,
  Paperclip,
  Phone,
  Pill,
  Pin,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  AdminOverviewPayload,
  AnnouncementCategory,
  AppointmentItem,
  AppointmentStatus,
} from "@/types/clinic";

type AdminTab = "appointments" | "records" | "announcements" | "patients" | "staff";

const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  "General",
  "Schedule",
  "Health Advisory",
  "Urgent",
];

function formatTime12h(t: string): string {
  if (!t) return "Not Set";
  const m = /^(\d{1,2}):(\d{2})/.exec(t);
  if (!m) return t;
  const h24 = Number(m[1]);
  const mins = m[2];
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${mins} ${suffix}`;
}

function statusBadgeClasses(status: AppointmentStatus): string {
  switch (status) {
    case "Accepted":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20";
    case "Done":
      return "bg-sky-50 text-sky-700 ring-1 ring-sky-600/20";
    case "Declined":
      return "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20";
    case "Cancelled":
      return "bg-slate-100 text-slate-600 ring-1 ring-slate-500/20";
    default:
      return "bg-amber-50 text-amber-700 ring-1 ring-amber-600/25";
  }
}

function categoryBadgeClasses(cat: AnnouncementCategory): string {
  switch (cat) {
    case "Urgent":
      return "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20";
    case "Health Advisory":
      return "bg-teal-50 text-teal-700 ring-1 ring-teal-600/20";
    case "Schedule":
      return "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20";
    default:
      return "bg-slate-100 text-slate-700 ring-1 ring-slate-500/20";
  }
}

async function fetchOverviewResponse() {
  const res = await fetch("/api/overview", { cache: "no-store" });
  const json = await res.json();
  return { ok: res.ok, json };
}

export default function AdminConsoleApp() {
  const patientPortalUrl =
    process.env.NEXT_PUBLIC_PATIENT_PORTAL_URL || "http://localhost:3000";

  const [booting, setBooting] = useState(true);
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
const [activeTab, setActiveTab] = useState<AdminTab>("appointments");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [toast, setToast] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Login form
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [resetPatientId, setResetPatientId] = useState("");
  const [resetManagerPassword, setResetManagerPassword] = useState("");
  const [issuedResetCode, setIssuedResetCode] = useState("");

  // Appointments filters & schedule suggestion modal
  const [apptStatusFilter, setApptStatusFilter] = useState<string>("All");
  const [apptQuery, setApptQuery] = useState("");
  const [suggestingAppt, setSuggestingAppt] = useState<AppointmentItem | null>(null);
  const [suggestedDate, setSuggestedDate] = useState("");
  const [suggestedTime, setSuggestedTime] = useState("");

  // Announcement composer
  const [annTitle, setAnnTitle] = useState("");
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>("General");
  const [annPinned, setAnnPinned] = useState(false);
  const [annBody, setAnnBody] = useState("");

  // Medical Record composer & archive filter
  const [recPatientId, setRecPatientId] = useState<string>("");
  const [recAppointmentId, setRecAppointmentId] = useState<string>("");
  const [recMarkDone, setRecMarkDone] = useState(true);
  const [recDiagnosis, setRecDiagnosis] = useState("");
  const [recNotes, setRecNotes] = useState("");
  const [recPrescription, setRecPrescription] = useState("");
  const [recBp, setRecBp] = useState("");
  const [recTemp, setRecTemp] = useState("");
  const [recWeight, setRecWeight] = useState("");
  const [recFileName, setRecFileName] = useState<string | null>(null);
  const [recFileMime, setRecFileMime] = useState<string | null>(null);
  const [recFileData, setRecFileData] = useState<string | null>(null);
  const [recFileSizeKb, setRecFileSizeKb] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [archivePatientFilter, setArchivePatientFilter] = useState<string>("All");
  const [archiveQuery, setArchiveQuery] = useState("");

  // Patients search
  const [patientQuery, setPatientQuery] = useState("");

  // Staff settings
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [newStaffTitle, setNewStaffTitle] = useState("Attending Physician");
  const [newStaffPassword, setNewStaffPassword] = useState("");
  const [currPass, setCurrPass] = useState("");
  const [nextPass, setNextPass] = useState("");

  const notify = useCallback((kind: "success" | "error", text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const applyOverviewResponse = useCallback(
    (ok: boolean, json: Record<string, unknown>) => {
      if (ok && json?.authenticated) {
        const payload = json as unknown as AdminOverviewPayload;
        setData(payload);
        setRecPatientId((prev) => {
          if (prev && payload.patients.some((p) => String(p.id) === prev)) {
            return prev;
          }
          return payload.patients[0] ? String(payload.patients[0].id) : "";
        });
      } else {
        setData(null);
    setIssuedResetCode("");
      }
    },
    []
  );

  const loadOverview = useCallback(async () => {
    try {
      const { ok, json } = await fetchOverviewResponse();
      applyOverviewResponse(ok, json);
    } catch {
      // Background / follow-up refresh ignores transient network failures
    }
  }, [applyOverviewResponse]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      const { ok, json } = await fetchOverviewResponse();
      applyOverviewResponse(ok, json);
    } catch {
      notify("error", "Could not connect to MixMed Staff API.");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchOverviewResponse()
      .then(({ ok, json }) => {
        if (active) applyOverviewResponse(ok, json);
      })
      .catch(() => {
        if (active) notify("error", "Could not connect to MixMed Staff API.");
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [applyOverviewResponse, notify]);

  // Live background sync with Supabase every 5s + on window focus
  useEffect(() => {
    if (!data) return;
    const interval = setInterval(() => {
      void loadOverview();
    }, 5000);
    const onFocus = () => {
      void loadOverview();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [data, loadOverview]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: staffEmail, password: staffPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Staff login failed.");
        return;
      }
      setStaffPassword("");
      await loadOverview();
      notify("success", `Signed in to Staff Console as ${json.fullName}.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setData(null);
    notify("success", "Signed out from Staff Console.");
  }

  async function updateAppointmentStatus(
    apptId: number,
    status: AppointmentStatus,
    schedule?: { suggestedDate: string; suggestedTime: string }
  ) {
    setBusy(true);
    try {
      const res = await fetch(`/api/appointments/${apptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, ...(schedule ? { action: "suggest", ...schedule } : {}) }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Failed to update appointment.");
        return;
      }
      setSuggestingAppt(null);
      setSuggestedDate(""); setSuggestedTime("");
      await loadOverview();
      notify("success", schedule ? "Suggested schedule sent for patient approval." : `Appointment #${apptId} marked as ${status}.`);
    } finally {
      setBusy(false);
    }
  }

  function startChartFromAppointment(appt: AppointmentItem) {
    setRecPatientId(String(appt.patientId));
    setRecAppointmentId(String(appt.id));
    setRecDiagnosis("");
    setRecNotes("");
    setRecPrescription("");
    setRecBp("");
    setRecTemp("");
    setRecWeight("");
    setRecFileName(null);
    setRecFileMime(null);
    setRecFileData(null);
    setRecFileSizeKb(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setRecMarkDone(true);
    setActiveTab("records");
  }

  async function handlePostAnnouncement(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: annTitle || "Clinic Update",
          category: annCategory,
          isPinned: annPinned,
          body: annBody,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Could not post announcement.");
        return;
      }
      setAnnTitle("");
      setAnnBody("");
      setAnnPinned(false);
      await loadOverview();
      notify("success", "Announcement published to Patient Bulletin!");
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePin(id: number, currentPinned: boolean) {
    setBusy(true);
    try {
      await fetch(`/api/announcements/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned: !currentPinned }),
      });
      await loadOverview();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAnnouncement(id: number) {
    setBusy(true);
    try {
      const res = await fetch(`/api/announcements/${id}`, { method: "DELETE" });
      if (res.ok) {
        await loadOverview();
        notify("success", "Announcement deleted.");
      }
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      clearSelectedFile();
      return;
    }
    if (file.size > 500 * 1024) {
      notify("error", "Attachment exceeds maximum size of 500 KB.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setRecFileName(file.name);
      setRecFileMime(file.type || "application/octet-stream");
      setRecFileData(String(reader.result));
      setRecFileSizeKb(Math.round((file.size / 1024) * 10) / 10);
    };
    reader.readAsDataURL(file);
  }

  function clearSelectedFile() {
    setRecFileName(null);
    setRecFileMime(null);
    setRecFileData(null);
    setRecFileSizeKb(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleCreateRecord(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: Number(recPatientId),
          appointmentId: recAppointmentId ? Number(recAppointmentId) : null,
          markAppointmentDone: Boolean(recAppointmentId) && recMarkDone,
          diagnosis: recDiagnosis,
          clinicalNotes: recNotes,
          prescription: recPrescription,
          vitalsBp: recBp,
          vitalsTemp: recTemp,
          vitalsWeight: recWeight,
          attachmentName: recFileName,
          attachmentMime: recFileMime,
          attachmentData: recFileData,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Could not save medical record.");
        return;
      }
      setRecAppointmentId("");
      setRecDiagnosis("");
      setRecNotes("");
      setRecPrescription("");
      setRecBp("");
      setRecTemp("");
      setRecWeight("");
      clearSelectedFile();
      await loadOverview();
      notify("success", "Medical chart saved and synced to Patient Portal!");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRecord(id: number) {
    setBusy(true);
    try {
      const res = await fetch(`/api/records/${id}`, { method: "DELETE" });
      if (res.ok) {
        await loadOverview();
        notify("success", "Medical record removed.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleIssueRecovery(e: FormEvent) {
    e.preventDefault(); setBusy(true); setIssuedResetCode("");
    try {
      const res = await fetch("/api/recovery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ patientId: Number(resetPatientId), currentPassword: resetManagerPassword }) });
      const json = await res.json();
      if (!res.ok) { notify("error", json?.error || "Unable to issue code."); return; }
      setIssuedResetCode(json.token); notify("success", "Recovery code issued. Verify the patient before sharing it.");
    } catch { notify("error", "Unable to connect. Please try again."); }
    finally { setResetManagerPassword(""); setBusy(false); }
  }

  async function handleAddStaff(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newStaffName,
          email: newStaffEmail,
          staffTitle: newStaffTitle,
          password: newStaffPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Could not create staff account.");
        return;
      }
      setNewStaffName("");
      setNewStaffEmail("");
      setNewStaffPassword("");
      notify("success", "New staff account created!");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateStaffPassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: currPass,
          newPassword: nextPass,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Could not update password.");
        return;
      }
      setCurrPass("");
      setNextPass("");
      notify("success", "Staff password updated.");
    } finally {
      setBusy(false);
    }
  }

  const filteredAppointments = useMemo(() => {
    const list = data?.appointments ?? [];
    return list.filter((a) => {
      if (apptStatusFilter !== "All" && a.status !== apptStatusFilter) {
        return false;
      }
      if (apptQuery.trim()) {
        const q = apptQuery.toLowerCase();
        return (
          a.patientName.toLowerCase().includes(q) ||
          a.department.toLowerCase().includes(q) ||
          (a.reason || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.appointments, apptStatusFilter, apptQuery]);

  const patientEligibleAppointments = useMemo(() => {
    if (!recPatientId || !data?.appointments) return [];
    return data.appointments.filter(
      (a) =>
        String(a.patientId) === recPatientId &&
        (a.status === "Accepted" || a.status === "Pending")
    );
  }, [data?.appointments, recPatientId]);

  const filteredRecords = useMemo(() => {
    const list = data?.records ?? [];
    return list.filter((r) => {
      if (
        archivePatientFilter !== "All" &&
        String(r.patientId) !== archivePatientFilter
      ) {
        return false;
      }
      if (archiveQuery.trim()) {
        const q = archiveQuery.toLowerCase();
        return (
          r.patientName.toLowerCase().includes(q) ||
          (r.diagnosis || "").toLowerCase().includes(q) ||
          (r.clinicalNotes || "").toLowerCase().includes(q) ||
          (r.prescription || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.records, archivePatientFilter, archiveQuery]);

  const filteredPatients = useMemo(() => {
    const list = data?.patients ?? [];
    if (!patientQuery.trim()) return list;
    const q = patientQuery.toLowerCase();
    return list.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.address || "").toLowerCase().includes(q) ||
        (p.phone || "").toLowerCase().includes(q) ||
        (p.bloodType || "").toLowerCase().includes(q)
    );
  }, [data?.patients, patientQuery]);

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-white">
        <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-6 py-4 backdrop-blur-md border border-white/15">
          <RefreshCw className="h-5 w-5 animate-spin text-sky-400" />
          <span className="text-sm font-medium tracking-wide">
            Connecting to MixMed Staff Console…
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-start gap-3 rounded-2xl px-4 py-3.5 shadow-2xl border backdrop-blur-xl ${
              toast.kind === "success"
                ? "bg-emerald-950/90 border-emerald-400/35 text-emerald-50"
                : "bg-rose-950/90 border-rose-400/35 text-rose-50"
            }`}
          >
            {toast.kind === "success" ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            )}
            <p className="text-sm font-medium leading-snug">{toast.text}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-2 text-white/60 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top Ecosystem Status Bar */}
      <div className="border-b border-white/10 bg-slate-950/60 backdrop-blur-md text-slate-300 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-300">
              <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
              Staff &amp; Admin System
            </span>

          </div>
          {!data && <a
            href={patientPortalUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium transition"
          >
            Open Patient Portal
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>}
        </div>
      </div>

      {/* ================================================================= */}
      {/* STAFF LOGIN SCREEN                                                */}
      {/* ================================================================= */}
      {!data ? (
        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-4xl grid md:grid-cols-12 rounded-3xl overflow-hidden shadow-2xl border border-white/15 bg-white/95 backdrop-blur-xl">
            <div className="md:col-span-5 bg-gradient-to-br from-slate-950 via-[#0f2942] to-sky-900 p-8 text-white flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center gap-2 rounded-2xl bg-white/10 px-3.5 py-2 border border-white/15 mb-6">
                  <Stethoscope className="h-5 w-5 text-sky-300" />
                  <span className="font-bold tracking-wider text-xs uppercase text-sky-200">
                    MixMed Staff Console
                  </span>
                </div>
                <h1 className="text-3xl font-extrabold tracking-tight leading-tight">
                  Clinical Operations &amp; Records Hub.
                </h1>
                <p className="mt-3.5 text-sm text-slate-200/90 leading-relaxed">
                  Triage incoming patient appointments, publish clinic advisories, log
                  electronic medical charts with lab attachments, and manage the MixMed
                  patient registry.
                </p>
              </div>

              <div className="mt-8 pt-5 border-t border-white/15 space-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>Authorized clinic personnel only</span>
                </div>
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-sky-400" />
                  <span>Real-time sync with Patient Portal</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-7 p-8 sm:p-10 bg-white text-slate-900 flex flex-col justify-center">
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    Staff Console Sign In
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Sign in with your staff email address and password.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email" autoComplete="username" maxLength={254}
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Password
                  </label>
                  <PasswordInput
                    required
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Enter staff password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold py-3.5 text-sm shadow-lg transition cursor-pointer"
                >
                  {busy ? "Authenticating…" : "Sign In as Clinic Staff"}
                </button>

              </form>
            </div>
          </div>
        </main>
      ) : (
        /* ================================================================= */
        /* AUTHENTICATED STAFF CONSOLE                                       */
        /* ================================================================= */
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
          {/* Header & KPI Bar */}
          <header className="relative z-20 rounded-3xl bg-white/95 backdrop-blur-xl border border-white/20 shadow-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-sky-600/25">
                  <Stethoscope className="h-6 w-6" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-600">
                    {data.staff.staffTitle || "Clinic Administrator"}
                  </span>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    MixMed Staff Console · {data.staff.fullName}
                  </h1>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <NotificationBell />
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 text-xs font-bold transition cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-sky-600" : ""}`}
                  />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>

            {/* Live KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Pending Queue
                </p>
                <p className="text-2xl font-extrabold text-amber-950 mt-0.5">
                  {data.stats.pendingAppointments}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/80 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Today Confirmed
                </p>
                <p className="text-2xl font-extrabold text-emerald-950 mt-0.5">
                  {data.stats.acceptedToday}
                </p>
              </div>
              <div className="rounded-2xl bg-sky-50/80 border border-sky-200/80 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                  Patients
                </p>
                <p className="text-2xl font-extrabold text-sky-950 mt-0.5">
                  {data.stats.totalPatients}
                </p>
              </div>
              <div className="rounded-2xl bg-indigo-50/80 border border-indigo-200/80 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                  Medical Charts
                </p>
                <p className="text-2xl font-extrabold text-indigo-950 mt-0.5">
                  {data.stats.totalRecords}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-2xl bg-slate-100 border border-slate-200 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Announcements
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-0.5">
                  {data.stats.totalAnnouncements}
                </p>
              </div>
            </div>

            {/* Module Tabs */}
            <nav className="pt-2 border-t border-slate-200/80 flex flex-wrap gap-2">
              {[
                {
                  id: "appointments",
                  label: "Appointments Queue",
                  icon: Calendar,
                  count: data.stats.pendingAppointments,
                },
                {
                  id: "records",
                  label: "Medical Records & Rx",
                  icon: FileText,
                  count: 0,
                },
                {
                  id: "announcements",
                  label: "Bulletin Announcements",
                  icon: Megaphone,
                  count: 0,
                },
                {
                  id: "patients",
                  label: "Patient Registry",
                  icon: Users,
                  count: 0,
                },
                {
                  id: "staff",
                  label: "Staff Access",
                  icon: KeyRound,
                  count: 0,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as AdminTab)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer ${
                      active
                        ? "bg-slate-900 text-white shadow-md"
                        : "bg-slate-100/90 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-extrabold">
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </header>

          {/* =============================================================== */}
          {/* MODULE 1: APPOINTMENTS QUEUE                                    */}
          {/* =============================================================== */}
          {activeTab === "appointments" && (
            <section className="rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Appointment Requests &amp; Triage
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Accept, suggest a schedule for patient approval, complete consultations, or jump directly
                    to charting.
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={apptQuery}
                    onChange={(e) => setApptQuery(e.target.value)}
                    placeholder="Search patient or department…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3.5 py-2 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {["All", "Pending", "Accepted", "Done", "Declined", "Cancelled"].map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setApptStatusFilter(st)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                        apptStatusFilter === st
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {st}
                    </button>
                  )
                )}
              </div>

              <div className="space-y-3.5">
                {filteredAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="rounded-2xl bg-slate-50 border border-slate-200/90 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-bold ${statusBadgeClasses(
                            appt.status
                          )}`}
                        >
                          {appt.status}
                        </span>
                        <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
                          {appt.department}
                        </span>
                        <span className="text-xs text-slate-400">#{appt.id}</span>
                      </div>

                      <h3 className="text-base font-extrabold text-slate-900">
                        {appt.patientName}
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {appt.patientGender || "—"} · Age {appt.patientAge ?? "—"}
                          {appt.patientPhone ? ` · ${appt.patientPhone}` : ""}
                        </span>
                      </h3>

                      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {appt.appointmentDate}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {formatTime12h(appt.appointmentTime)}
                        </span>
                        {appt.handledByName && (
                          <span className="text-slate-500 font-normal">
                            Handled by: <strong>{appt.handledByName}</strong>
                          </span>
                        )}
                      </div>

                      {appt.reason && (
                        <p className="text-xs text-slate-600 pt-0.5">
                          <strong className="text-slate-800">Patient Note:</strong>{" "}
                          {appt.reason}
                        </p>
                      )}

                      {appt.suggestedDate && <p className="text-sm text-sky-700">Suggested: {appt.suggestedDate} at {appt.suggestedTime} · Awaiting patient approval</p>}
                      {appt.status === "Declined" && appt.declineReason && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 mt-1">
                          <strong>Decline Reason:</strong> {appt.declineReason}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy || appt.status !== "Pending" || !!appt.suggestedDate}
                        onClick={() => updateAppointmentStatus(appt.id, "Accepted")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept
                      </button>

                      <button
                        type="button"
                        disabled={busy || appt.status !== "Pending"}
                        onClick={() => {
                          setSuggestingAppt(appt);
                          setSuggestedDate(appt.suggestedDate || appt.appointmentDate); setSuggestedTime((appt.suggestedTime || appt.appointmentTime).slice(0, 5));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Suggest Schedule
                      </button>

                      <button
                        type="button"
                        disabled={busy || appt.status !== "Accepted"}
                        onClick={() => startChartFromAppointment(appt)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Done
                      </button>

                      <button
                        type="button"
                        onClick={() => startChartFromAppointment(appt)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 ring-1 ring-sky-600/20 px-3.5 py-2 text-xs font-bold transition cursor-pointer"
                      >
                        <ClipboardPlus className="h-3.5 w-3.5" />
                        Chart Visit
                      </button>
                    </div>
                  </div>
                ))}

                {filteredAppointments.length === 0 && (
                  <div className="text-center py-12 text-slate-500 text-sm">
                    No appointment requests match this filter.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* =============================================================== */}
          {/* MODULE 2: MEDICAL RECORDS & RX                                  */}
          {/* =============================================================== */}
          {activeTab === "records" && (
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Composer */}
              <section className="lg:col-span-5 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 h-fit">
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="h-10 w-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <ClipboardPlus className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      {recAppointmentId ? `Record Visit Findings · Appointment #${recAppointmentId}` : "Add Medical Record"}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Log clinical findings, vitals, prescriptions &amp; lab files. Saving also completes the linked visit when selected.
                    </p>
                  </div>
                </div>

                {data.patients.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No registered patients yet. Once a patient registers, you can create
                    charts here.
                  </p>
                ) : (
                  <form onSubmit={handleCreateRecord} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Select Patient *
                      </label>
                      <select
                        required
                        value={recPatientId}
                        onChange={(e) => {
                          setRecPatientId(e.target.value);
                          setRecAppointmentId("");
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
                      >
                        {data.patients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} ({p.gender || "—"}, Age {p.age ?? "—"})
                          </option>
                        ))}
                      </select>
                    </div>

                    {patientEligibleAppointments.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                          Link to Active Appointment (Optional)
                        </label>
                        <select
                          value={recAppointmentId}
                          onChange={(e) => setRecAppointmentId(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
                        >
                          <option value="">— Standalone Chart Entry —</option>
                          {patientEligibleAppointments.map((ap) => (
                            <option key={ap.id} value={ap.id}>
                              #{ap.id} · {ap.appointmentDate}{" "}
                              {formatTime12h(ap.appointmentTime)} ({ap.department})
                            </option>
                          ))}
                        </select>
                        {recAppointmentId && (
                          <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={recMarkDone}
                              onChange={(e) => setRecMarkDone(e.target.checked)}
                              className="rounded border-slate-300"
                            />
                            Automatically mark linked appointment as Done
                          </label>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Diagnosis / Consultation Title
                      </label>
                      <input
                        type="text"
                        value={recDiagnosis}
                        onChange={(e) => setRecDiagnosis(e.target.value)}
                        placeholder="e.g. Upper Respiratory Check-Up / General Physical"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          BP
                        </label>
                        <input
                          type="text"
                          value={recBp}
                          onChange={(e) => setRecBp(e.target.value)}
                          placeholder="120/80"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-sky-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Temp
                        </label>
                        <input
                          type="text"
                          value={recTemp}
                          onChange={(e) => setRecTemp(e.target.value)}
                          placeholder="36.6 °C"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-sky-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Weight
                        </label>
                        <input
                          type="text"
                          value={recWeight}
                          onChange={(e) => setRecWeight(e.target.value)}
                          placeholder="65 kg"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-sky-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Clinical Findings / Message
                      </label>
                      <textarea
                        rows={3}
                        value={recNotes}
                        onChange={(e) => setRecNotes(e.target.value)}
                        placeholder="Record physical exam notes, lab observations, and patient instructions…"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none resize-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Prescription (Rx)
                      </label>
                      <textarea
                        rows={2}
                        value={recPrescription}
                        onChange={(e) => setRecPrescription(e.target.value)}
                        placeholder="Medication name, dosage, frequency, and duration…"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-sky-600 focus:bg-white focus:outline-none resize-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Attachment (PDF, PNG, JPEG, WebP or text · Max 500 KB)
                      </label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp,text/plain"
                        onChange={handleFileChange}
                        className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-slate-800"
                      />
                      {recFileName && (
                        <div className="mt-2 flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs text-emerald-800">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <Paperclip className="h-3.5 w-3.5 shrink-0" />
                            {recFileName} ({recFileSizeKb} KB)
                          </span>
                          <button
                            type="button"
                            onClick={clearSelectedFile}
                            className="text-emerald-700 hover:text-emerald-950 font-bold ml-2"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold py-3 text-sm shadow-lg shadow-sky-600/20 transition cursor-pointer"
                    >
                      {busy ? "Saving Record…" : recAppointmentId && recMarkDone ? "Save Findings & Complete Visit" : "Save Medical Record"}
                    </button>
                  </form>
                )}
              </section>

              {/* Archive */}
              <section className="lg:col-span-7 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Clinical Chart History
                    </h2>
                    <p className="text-xs text-slate-500">
                      Review all logged records, prescriptions, and uploaded files.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={archivePatientFilter}
                      onChange={(e) => setArchivePatientFilter(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-sky-600 focus:outline-none"
                    >
                      <option value="All">All Patients</option>
                      {data.patients.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.fullName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={archiveQuery}
                      onChange={(e) => setArchiveQuery(e.target.value)}
                      placeholder="Filter charts…"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-3.5 max-h-[720px] overflow-y-auto pr-1">
                  {filteredRecords.map((rec) => (
                    <article
                      key={rec.id}
                      className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-sky-100 text-sky-800 px-2.5 py-0.5 text-[11px] font-bold">
                              {rec.patientName}
                            </span>
                            <span className="text-xs text-slate-400">
                              {rec.loggedAt}
                            </span>
                          </div>
                          <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                            {rec.diagnosis || "Clinical Consultation"}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {rec.hasAttachment && (
                            <a
                              href={`/api/records/${rec.id}/attachment`}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-2.5 py-1.5 text-xs font-bold transition"
                            >
                              <Download className="h-3.5 w-3.5" />
                              File
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec.id)}
                            title="Delete record"
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1.5 text-xs font-bold transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {(rec.vitalsBp || rec.vitalsTemp || rec.vitalsWeight) && (
                        <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-600">
                          {rec.vitalsBp && (
                            <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">
                              BP: {rec.vitalsBp}
                            </span>
                          )}
                          {rec.vitalsTemp && (
                            <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">
                              Temp: {rec.vitalsTemp}
                            </span>
                          )}
                          {rec.vitalsWeight && (
                            <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">
                              Wt: {rec.vitalsWeight}
                            </span>
                          )}
                        </div>
                      )}

                      {rec.clinicalNotes && (
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                          <strong className="text-slate-900">Findings: </strong>
                          {rec.clinicalNotes}
                        </p>
                      )}

                      {rec.prescription && (
                        <div className="rounded-xl bg-teal-50/80 border border-teal-200/80 px-3 py-2 text-xs text-teal-950 flex items-start gap-2">
                          <Pill className="h-3.5 w-3.5 text-teal-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>Rx:</strong> {rec.prescription}
                          </span>
                        </div>
                      )}
                    </article>
                  ))}

                  {filteredRecords.length === 0 && (
                    <div className="text-center py-12 text-slate-500 text-sm">
                      No medical chart entries match this filter.
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* =============================================================== */}
          {/* MODULE 3: ANNOUNCEMENTS                                         */}
          {/* =============================================================== */}
          {activeTab === "announcements" && (
            <div className="grid lg:grid-cols-12 gap-6">
              <section className="lg:col-span-5 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 h-fit">
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="h-10 w-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Megaphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Publish Announcement
                    </h2>
                    <p className="text-xs text-slate-500">
                      Broadcast updates immediately to all Patient Portals.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePostAnnouncement} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Headline Title
                    </label>
                    <input
                      type="text"
                      required
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="e.g. Holiday Schedule Advisory"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-amber-500 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Category
                      </label>
                      <select
                        value={annCategory}
                        onChange={(e) =>
                          setAnnCategory(e.target.value as AnnouncementCategory)
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-amber-500 focus:bg-white focus:outline-none"
                      >
                        {ANNOUNCEMENT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={annPinned}
                        onChange={(e) => setAnnPinned(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Pin to Bulletin Top
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Announcement Message *
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      placeholder="Write the full announcement for MixMed patients…"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-amber-500 focus:bg-white focus:outline-none resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white font-bold py-3 text-sm shadow-lg shadow-amber-500/20 transition cursor-pointer"
                  >
                    {busy ? "Publishing…" : "Post Announcement"}
                  </button>
                </form>
              </section>

              <section className="lg:col-span-7 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 space-y-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Active Bulletin Posts
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pin urgent notices or delete outdated announcements.
                  </p>
                </div>

                <div className="space-y-3.5">
                  {data.announcements.map((ann) => (
                    <div
                      key={ann.id}
                      className={`rounded-2xl p-4 border ${
                        ann.isPinned
                          ? "bg-amber-50/70 border-amber-300"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${categoryBadgeClasses(
                              ann.category
                            )}`}
                          >
                            {ann.category}
                          </span>
                          <span className="text-xs text-slate-500">
                            {ann.postedDate} · {ann.authorName}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTogglePin(ann.id, ann.isPinned)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                              ann.isPinned
                                ? "bg-amber-500 text-white"
                                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            <Pin className="h-3 w-3" />
                            {ann.isPinned ? "Pinned" : "Pin"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnnouncement(ann.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1 text-xs font-bold transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </div>

                      <h3 className="text-sm font-extrabold text-slate-900">
                        {ann.title}
                      </h3>
                      <p className="text-xs text-slate-700 mt-1 leading-relaxed whitespace-pre-line">
                        {ann.body}
                      </p>
                    </div>
                  ))}
                  {data.announcements.length === 0 && (
                    <div className="text-center py-12 text-slate-500 text-sm">
                      No announcements posted yet.
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* =============================================================== */}
          {/* MODULE 4: PATIENT REGISTRY                                      */}
          {/* =============================================================== */}
          {activeTab === "patients" && (
            <section className="rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Registered Patients Directory
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Complete demographic profiles, allergy flags, and quick charting
                    shortcuts.
                  </p>
                </div>

                <div className="relative w-full sm:w-80">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={patientQuery}
                    onChange={(e) => setPatientQuery(e.target.value)}
                    placeholder="Search name, city, phone, blood type…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3.5 py-2 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {filteredPatients.map((pt) => (
                  <div
                    key={pt.id}
                    className="rounded-2xl bg-slate-50 border border-slate-200/90 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-extrabold text-slate-900">
                            {pt.fullName}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {pt.gender || "—"} · Age {pt.age ?? "—"} · Born{" "}
                            {pt.birthdate || "—"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {pt.bloodType && (
                            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-600/15">
                              {pt.bloodType}
                            </span>
                          )}
                          <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                            ID #{pt.id}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-slate-600 pt-1">
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{pt.address || "No address provided"}</span>
                        </p>
                        {pt.phone && (
                          <p className="flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>{pt.phone}</span>
                          </p>
                        )}
                        {pt.allergies && (
                          <p className="text-rose-700 font-semibold">
                            Allergies: {pt.allergies}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-slate-500">
                        <strong>{pt.appointmentCount}</strong> visits ·{" "}
                        <strong>{pt.recordCount}</strong> charts
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setArchivePatientFilter(String(pt.id));
                            setActiveTab("records");
                          }}
                          className="rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                        >
                          View History
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRecPatientId(String(pt.id));
                            setArchivePatientFilter(String(pt.id));
                            setActiveTab("records");
                          }}
                          className="rounded-xl bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                        >
                          + Add Chart
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {filteredPatients.length === 0 && (
                  <div className="md:col-span-2 text-center py-12 text-slate-500 text-sm">
                    No matching patient records found.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* =============================================================== */}
          {/* MODULE 5: STAFF ACCESS & SECURITY                               */}
          {/* =============================================================== */}
          {activeTab === "staff" && (
            <div className="grid lg:grid-cols-12 gap-6">
              {data.staff.canManageStaff && (
              <section className="lg:col-span-6 rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20">
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="h-10 w-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <UserPlus className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Add Clinic Staff Account
                    </h2>
                    <p className="text-xs text-slate-500">
                      Provision an additional physician, nurse, or front-desk admin.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleAddStaff} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Staff Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder="e.g. Dr. Reyes"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Staff Email Address</label>
                    <input type="email" required maxLength={254} autoComplete="email" value={newStaffEmail} onChange={e => setNewStaffEmail(e.target.value)} placeholder="staff@gmail.com" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Clinical Role / Title
                    </label>
                    <input
                      type="text"
                      value={newStaffTitle}
                      onChange={(e) => setNewStaffTitle(e.target.value)}
                      placeholder="Attending Physician"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Temporary Password
                    </label>
                    <PasswordInput
                      required
                      minLength={12}
                      maxLength={128}
                      value={newStaffPassword}
                      onChange={(e) => setNewStaffPassword(e.target.value)}
                      placeholder="Minimum 12 characters"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold py-3 text-sm transition cursor-pointer"
                  >
                    Create Staff Account
                  </button>
                </form>
              </section>
              )}


              <section className="lg:col-span-6 rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20 h-fit">
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="h-10 w-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Update Your Staff Password
                    </h2>
                    <p className="text-xs text-slate-500">
                      Signed in as <strong>{data.staff.fullName}</strong>.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleUpdateStaffPassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Current Password
                    </label>
                    <PasswordInput
                      required
                      value={currPass}
                      onChange={(e) => setCurrPass(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      New Password
                    </label>
                    <PasswordInput
                      required
                      minLength={12}
                      maxLength={128}
                      value={nextPass}
                      onChange={(e) => setNextPass(e.target.value)}
                      placeholder="Minimum 12 characters"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold py-3 text-sm transition cursor-pointer"
                  >
                    Update Password
                  </button>
                </form>
              </section>

              {data.staff.canManageStaff && (
                <section className="lg:col-span-12 rounded-3xl bg-white/95 p-6 shadow-xl space-y-3">
                  <h2 className="text-lg font-extrabold">Patient Account Recovery</h2>
                  <p className="text-sm text-slate-500">Verify the patient&apos;s identity through clinic procedures before issuing a code. Find their ID in the patient directory.</p>
                  <form onSubmit={handleIssueRecovery} className="flex flex-wrap gap-3 items-end">
                    <label className="text-sm font-bold">Patient ID<input type="number" min="1" required value={resetPatientId} onChange={(e) => { setResetPatientId(e.target.value); setIssuedResetCode(""); }} className="block rounded-xl border border-slate-200 p-3" /></label>
                    <label className="text-sm font-bold">Your current password<PasswordInput required autoComplete="current-password" maxLength={128} value={resetManagerPassword} onChange={(e) => setResetManagerPassword(e.target.value)} className="block rounded-xl border border-slate-200 p-3" /></label>
                    <button disabled={busy} className="rounded-xl bg-slate-900 text-white font-bold p-3 disabled:opacity-60">Issue Recovery Code</button>
                  </form>
                  {issuedResetCode && <div className="rounded-xl bg-amber-50 p-4 space-y-2"><p className="text-sm">Single-use code, valid for 15 minutes. Share directly with the verified patient.</p><code className="block break-all select-all">{issuedResetCode}</code><button className="text-sm underline" onClick={() => setIssuedResetCode("")}>Hide code</button></div>}
                </section>
              )}
            </div>
          )}

          {/* Suggest Appointment Modal */}
          {suggestingAppt && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">
                      Suggest Appointment Schedule
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {suggestingAppt.patientName} · {suggestingAppt.appointmentDate} at{" "}
                      {formatTime12h(suggestingAppt.appointmentTime)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSuggestingAppt(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Suggested date and time (patient approval required)
                  </label>
                  <input aria-label="Suggested date" type="date" value={suggestedDate} onChange={e => setSuggestedDate(e.target.value)} className="w-full rounded-xl border p-3" />
                  <input aria-label="Suggested time" type="time" value={suggestedTime} onChange={e => setSuggestedTime(e.target.value)} className="w-full rounded-xl border p-3 mt-2" />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSuggestingAppt(null)}
                    className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      updateAppointmentStatus(
                        suggestingAppt.id,
                        "Pending",
                        { suggestedDate, suggestedTime }
                      )
                    }
                    className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    Send Suggestion
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
