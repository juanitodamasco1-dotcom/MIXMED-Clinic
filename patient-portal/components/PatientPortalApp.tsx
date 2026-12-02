"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileText,
  HeartPulse,
  KeyRound,
  LogOut,
  MapPin,
  Megaphone,
  Phone,
  Pill,
  Pin,
  PlusCircle,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import type {
  AnnouncementCategory,
  AppointmentItem,
  AppointmentStatus,
  MedicalRecordItem,
  PatientDashboardPayload,
  PatientProfile,
} from "@/types/clinic";

type AuthView = "login" | "register" | "recover";
type PortalTab = "overview" | "announcements" | "appointments" | "records" | "profile";

const DEPARTMENTS = [
  "General Consultation",
  "Internal Medicine",
  "Pediatrics & Family Care",
  "Laboratory & Diagnostics",
  "Cardiology & Vitals",
  "Dental & Oral Care",
  "Follow-Up Consultation",
];

const QUICK_TIMES = [
  "08:30",
  "09:00",
  "10:00",
  "11:00",
  "13:30",
  "14:30",
  "15:30",
  "16:30",
];

const BLOOD_TYPES = ["", "O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

function computeAge(dob: string): string {
  if (!dob) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob);
  if (!m) return "";
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const now = new Date();
  let age = now.getFullYear() - y;
  const diff = now.getMonth() - mo;
  if (diff < 0 || (diff === 0 && now.getDate() < d)) age -= 1;
  return String(Math.max(age, 0));
}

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

async function fetchDashboardResponse() {
  const res = await fetch("/api/dashboard", { cache: "no-store" });
  const json = await res.json();
  return { ok: res.ok, json };
}

export default function PatientPortalApp() {
  const adminUrl =
    process.env.NEXT_PUBLIC_ADMIN_PORTAL_URL || "http://localhost:3001";

  const [booting, setBooting] = useState(true);
  const [data, setData] = useState<PatientDashboardPayload | null>(null);
  const [dbStatus, setDbStatus] = useState<{
    host: string;
    port: number;
    database: string;
  } | null>(null);

  const [authView, setAuthView] = useState<AuthView>("login");
  const [activeTab, setActiveTab] = useState<PortalTab>("overview");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [toast, setToast] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Login form
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register form
  const [regName, setRegName] = useState("");
  const [regBirthdate, setRegBirthdate] = useState("");
  const [regGender, setRegGender] = useState("Male");
  const [regPhone, setRegPhone] = useState("");
  const [regBloodType, setRegBloodType] = useState("");
  const [regAllergies, setRegAllergies] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [regPassword, setRegPassword] = useState("");

  // Recovery form
  const [forgotName, setForgotName] = useState("");
  const [forgotBirthdate, setForgotBirthdate] = useState("");
  const [recoveryVerifiedName, setRecoveryVerifiedName] = useState<string | null>(
    null
  );
  const [recoveryNewPassword, setRecoveryNewPassword] = useState("");

  // Book appointment form
  const todayIso = useMemo(() => new Date().toLocaleDateString("en-CA"), []);
  const [apptDate, setApptDate] = useState(todayIso);
  const [apptTime, setApptTime] = useState("09:00");
  const [apptDept, setApptDept] = useState(DEPARTMENTS[0]);
  const [apptReason, setApptReason] = useState("");
  const [apptFilter, setApptFilter] = useState<string>("All");

  // Announcements filter
  const [annCategoryFilter, setAnnCategoryFilter] = useState<string>("All");
  const [annQuery, setAnnQuery] = useState("");

  // Medical records filter & printable modal
  const [recordQuery, setRecordQuery] = useState("");
  const [printRecord, setPrintRecord] = useState<MedicalRecordItem | null>(null);

  // Password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const notify = useCallback((kind: "success" | "error", text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const applyDashboardResponse = useCallback(
    (ok: boolean, json: Record<string, unknown>) => {
      if (json?.dbInfo) {
        setDbStatus(json.dbInfo as { host: string; port: number; database: string });
      }
      if (ok && json?.authenticated) {
        setData(json as unknown as PatientDashboardPayload);
      } else {
        setData(null);
      }
    },
    []
  );

  const loadDashboard = useCallback(async () => {
    try {
      const { ok, json } = await fetchDashboardResponse();
      applyDashboardResponse(ok, json);
    } catch {
      // Background / follow-up refresh ignores transient network failures
    }
  }, [applyDashboardResponse]);

  async function handleManualSync() {
    setRefreshing(true);
    try {
      const { ok, json } = await fetchDashboardResponse();
      applyDashboardResponse(ok, json);
    } catch {
      notify("error", "Could not reach MixMed Patient API.");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchDashboardResponse()
      .then(({ ok, json }) => {
        if (active) applyDashboardResponse(ok, json);
      })
      .catch(() => {
        if (active) notify("error", "Could not reach MixMed Patient API.");
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [applyDashboardResponse, notify]);

  // Live background sync with MySQL so Staff actions appear automatically
  useEffect(() => {
    if (!data) return;
    const interval = setInterval(() => {
      void loadDashboard();
    }, 5000);
    const onFocus = () => {
      void loadDashboard();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [data, loadDashboard]);

  const markSeen = useCallback(
    async (section: "announcements" | "appointments" | "records") => {
      try {
        await fetch("/api/seen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ section }),
        });
        await loadDashboard();
      } catch {
        // Ignore transient seen errors
      }
    },
    [loadDashboard]
  );

  const selectTab = (tab: PortalTab) => {
    setActiveTab(tab);
    if (tab === "announcements" && (data?.badges.announcements ?? 0) > 0) {
      markSeen("announcements");
    } else if (tab === "appointments" && (data?.badges.appointments ?? 0) > 0) {
      markSeen("appointments");
    } else if (tab === "records" && (data?.badges.records ?? 0) > 0) {
      markSeen("records");
    }
  };

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: loginName, password: loginPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Login failed.");
        return;
      }
      setLoginPassword("");
      setActiveTab("overview");
      await loadDashboard();
      notify("success", `Welcome back, ${json.fullName}!`);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: regName,
          birthdate: regBirthdate,
          gender: regGender,
          phone: regPhone,
          bloodType: regBloodType,
          allergies: regAllergies,
          address: regAddress,
          password: regPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Registration failed.");
        return;
      }
      setRegName("");
      setRegBirthdate("");
      setRegPhone("");
      setRegBloodType("");
      setRegAllergies("");
      setRegAddress("");
      setRegPassword("");
      setActiveTab("overview");
      await loadDashboard();
      notify("success", "Account created and signed in!");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecover(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const action = recoveryVerifiedName ? "reset" : "verify";
      const res = await fetch("/api/auth/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          fullName: forgotName,
          birthdate: forgotBirthdate,
          newPassword: recoveryNewPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Recovery failed.");
        return;
      }
      if (action === "verify") {
        setRecoveryVerifiedName(json.fullName);
        notify("success", "Identity verified! Enter your new password below.");
      } else {
        notify("success", "Password updated! You can now sign in.");
        setLoginName(json.fullName);
        setRecoveryVerifiedName(null);
        setRecoveryNewPassword("");
        setForgotBirthdate("");
        setAuthView("login");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setData(null);
    setAuthView("login");
    notify("success", "Signed out safely.");
  }

  async function handleBookAppointment(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentDate: apptDate,
          appointmentTime: apptTime,
          department: apptDept,
          reason: apptReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Could not book appointment.");
        return;
      }
      setApptReason("");
      await loadDashboard();
      notify("success", "Appointment request submitted! Waiting for clinic approval.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelAppointment(appt: AppointmentItem) {
    setBusy(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: appt.id, action: "cancel" }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Unable to cancel appointment.");
        return;
      }
      await loadDashboard();
      notify("success", "Pending appointment cancelled.");
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Failed to change password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      notify("success", "Account password updated.");
    } finally {
      setBusy(false);
    }
  }

  const filteredAnnouncements = useMemo(() => {
    const list = data?.announcements ?? [];
    return list.filter((a) => {
      if (annCategoryFilter !== "All" && a.category !== annCategoryFilter) {
        return false;
      }
      if (annQuery.trim()) {
        const q = annQuery.toLowerCase();
        return (
          a.title.toLowerCase().includes(q) ||
          a.body.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.announcements, annCategoryFilter, annQuery]);

  const filteredAppointments = useMemo(() => {
    const list = data?.appointments ?? [];
    if (apptFilter === "All") return list;
    return list.filter((a) => a.status === apptFilter);
  }, [data?.appointments, apptFilter]);

  const filteredRecords = useMemo(() => {
    const list = data?.records ?? [];
    if (!recordQuery.trim()) return list;
    const q = recordQuery.toLowerCase();
    return list.filter(
      (r) =>
        (r.diagnosis || "").toLowerCase().includes(q) ||
        (r.clinicalNotes || "").toLowerCase().includes(q) ||
        (r.prescription || "").toLowerCase().includes(q) ||
        (r.staffName || "").toLowerCase().includes(q)
    );
  }, [data?.records, recordQuery]);

  const upcomingAppointment = useMemo(() => {
    const list = data?.appointments ?? [];
    return (
      list.find(
        (a) =>
          (a.status === "Accepted" || a.status === "Pending") &&
          a.appointmentDate >= todayIso
      ) || list[0] || null
    );
  }, [data?.appointments, todayIso]);

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-white">
        <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-6 py-4 backdrop-blur-md border border-white/15">
          <RefreshCw className="h-5 w-5 animate-spin text-teal-400" />
          <span className="text-sm font-medium tracking-wide">
            Connecting to MixMed Clinic Patient Portal…
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 max-w-md no-print animate-in fade-in slide-in-from-top-2">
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
      <div className="border-b border-white/10 bg-slate-950/50 backdrop-blur-md text-slate-300 text-xs no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-teal-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Patient System · Port 3000
            </span>
            {(data?.dbInfo || dbStatus) && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300 border border-white/10">
                <Database className="h-3 w-3 text-teal-400" />
                PHIDE MySQL {(data?.dbInfo || dbStatus)?.host}:
                {(data?.dbInfo || dbStatus)?.port} ·{" "}
                {(data?.dbInfo || dbStatus)?.database}
              </span>
            )}
          </div>
          <a
            href={adminUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-teal-300 hover:text-teal-200 font-medium transition"
          >
            Open Staff Console (Port 3001)
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* ================================================================= */}
      {/* AUTHENTICATION SCREEN                                             */}
      {/* ================================================================= */}
      {!data ? (
        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-5xl grid lg:grid-cols-12 rounded-3xl overflow-hidden shadow-2xl border border-white/15 bg-white/95 backdrop-blur-xl">
            {/* Left Brand Showcase */}
            <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 via-[#102d47] to-teal-900 p-8 sm:p-10 text-white flex flex-col justify-between relative overflow-hidden">
              <div className="relative z-10">
                <div className="inline-flex items-center gap-2.5 rounded-2xl bg-white/10 px-3.5 py-2 border border-white/15 mb-6">
                  <Stethoscope className="h-5 w-5 text-teal-300" />
                  <span className="font-bold tracking-wider text-xs uppercase text-teal-200">
                    MixMed Clinic
                  </span>
                </div>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                  Your Care, Charts &amp; Visits in One Place.
                </h1>
                <p className="mt-4 text-sm text-slate-200/90 leading-relaxed">
                  Book clinic consultations, receive real-time appointment updates from our
                  medical staff, download lab attachments, and review your prescriptions
                  anytime.
                </p>

                <div className="mt-8 space-y-3.5 text-sm">
                  <div className="flex items-center gap-3 text-slate-100">
                    <div className="h-8 w-8 rounded-xl bg-teal-400/20 flex items-center justify-center text-teal-300">
                      <Calendar className="h-4 w-4" />
                    </div>
                    <span>Instant appointment requests &amp; live status tracking</span>
                  </div>
                  <div className="flex items-center gap-3 text-slate-100">
                    <div className="h-8 w-8 rounded-xl bg-sky-400/20 flex items-center justify-center text-sky-300">
                      <FileText className="h-4 w-4" />
                    </div>
                    <span>Digital prescriptions, vitals &amp; downloadable attachments</span>
                  </div>
                  <div className="flex items-center gap-3 text-slate-100">
                    <div className="h-8 w-8 rounded-xl bg-emerald-400/20 flex items-center justify-center text-emerald-300">
                      <ShieldCheck className="h-4 w-4" />
                    </div>
                    <span>Connected live to PHIDE MySQL relational database</span>
                  </div>
                </div>
              </div>

              <div className="relative z-10 mt-10 pt-6 border-t border-white/15 text-xs text-slate-300">
                <p className="font-semibold text-white">Clinic Hours</p>
                <p className="mt-0.5">Monday – Saturday · 8:00 AM to 5:00 PM</p>
              </div>
            </div>

            {/* Right Interactive Auth Forms */}
            <div className="lg:col-span-7 p-8 sm:p-10 bg-white text-slate-900">
              {/* View Switcher Pills */}
              <div className="inline-flex rounded-xl bg-slate-100 p-1 mb-7">
                <button
                  type="button"
                  onClick={() => setAuthView("login")}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                    authView === "login"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Patient Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthView("register")}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                    authView === "register"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthView("recover");
                    setRecoveryVerifiedName(null);
                  }}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                    authView === "recover"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Account Recovery
                </button>
              </div>

              {authView === "login" && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Patient Sign In
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Sign in with your registered full name and password.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={loginName}
                      onChange={(e) => setLoginName(e.target.value)}
                      placeholder="e.g. Demo Patient"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold py-3.5 text-sm shadow-lg shadow-teal-600/20 transition cursor-pointer"
                  >
                    {busy ? "Signing In…" : "Sign In to Patient Portal"}
                  </button>

                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600">
                      <span className="font-bold text-slate-800">Demo Account:</span>{" "}
                      Demo Patient / <code className="font-mono">demo123</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginName("Demo Patient");
                        setLoginPassword("demo123");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Fill Demo Credentials
                    </button>
                  </div>
                </form>
              )}

              {authView === "register" && (
                <form onSubmit={handleRegister} className="space-y-3.5">
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Create Patient Account
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      Register once to book appointments and access your MixMed records.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="e.g. Juan Dela Cruz"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Birthdate *
                      </label>
                      <input
                        type="date"
                        required
                        max={todayIso}
                        value={regBirthdate}
                        onChange={(e) => setRegBirthdate(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Age
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={computeAge(regBirthdate)}
                          placeholder="Auto"
                          className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Gender
                        </label>
                        <select
                          value={regGender}
                          onChange={(e) => setRegGender(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                        >
                          <option>Male</option>
                          <option>Female</option>
                          <option>Other</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Contact Phone
                      </label>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+63 9XX XXX XXXX"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Blood Type
                      </label>
                      <select
                        value={regBloodType}
                        onChange={(e) => setRegBloodType(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      >
                        {BLOOD_TYPES.map((bt) => (
                          <option key={bt} value={bt}>
                            {bt || "Not specified"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Known Allergies (Optional)
                      </label>
                      <input
                        type="text"
                        value={regAllergies}
                        onChange={(e) => setRegAllergies(e.target.value)}
                        placeholder="e.g. Penicillin, Seafood, or None"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Complete Address *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={regAddress}
                        onChange={(e) => setRegAddress(e.target.value)}
                        placeholder="Street, Barangay, City / Province"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-teal-600 focus:bg-white focus:outline-none resize-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Account Password *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create password (min. 4 characters)"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold py-3 text-sm shadow-lg shadow-teal-600/20 transition cursor-pointer"
                  >
                    {busy ? "Creating Account…" : "Complete Registration"}
                  </button>
                </form>
              )}

              {authView === "recover" && (
                <form onSubmit={handleRecover} className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Account Recovery
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Verify your registered full name and birthdate to securely reset your
                      password.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Registered Full Name
                    </label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(recoveryVerifiedName)}
                      value={forgotName}
                      onChange={(e) => setForgotName(e.target.value)}
                      placeholder="Enter registered full name"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm disabled:opacity-70 focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Birthdate
                    </label>
                    <input
                      type="date"
                      required
                      disabled={Boolean(recoveryVerifiedName)}
                      value={forgotBirthdate}
                      onChange={(e) => setForgotBirthdate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm disabled:opacity-70 focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {recoveryVerifiedName && (
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                      <div className="flex items-center gap-2 text-emerald-800 text-xs font-bold">
                        <UserCheck className="h-4 w-4" />
                        Account verified for {recoveryVerifiedName}
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-emerald-900 mb-1">
                          New Password
                        </label>
                        <input
                          type="password"
                          required
                          minLength={4}
                          value={recoveryNewPassword}
                          onChange={(e) => setRecoveryNewPassword(e.target.value)}
                          placeholder="Enter new password (min. 4 characters)"
                          className="w-full rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold py-3.5 text-sm transition cursor-pointer"
                  >
                    {busy
                      ? "Processing…"
                      : recoveryVerifiedName
                      ? "Save New Password"
                      : "Verify Identity"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </main>
      ) : (
        /* ================================================================= */
        /* AUTHENTICATED PATIENT PORTAL                                      */
        /* ================================================================= */
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
          {/* Top Navigation Header */}
          <header className="rounded-3xl bg-white/95 backdrop-blur-xl border border-white/20 shadow-xl p-4 sm:p-6 no-print">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-teal-500/25 font-extrabold text-lg">
                  {data.user.fullName.slice(0, 1).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-teal-600">
                      MixMed Patient Portal
                    </span>
                    {data.user.bloodType && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-600/15">
                        Blood {data.user.bloodType}
                      </span>
                    )}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    Welcome, {data.user.fullName}
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={refreshing}
                  title="Sync latest updates from MySQL"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 text-xs font-bold transition cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-teal-600" : ""}`}
                  />
                  Sync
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

            {/* Navigation Tabs */}
            <nav className="mt-5 pt-4 border-t border-slate-200/80 flex flex-wrap gap-2">
              {[
                { id: "overview", label: "Overview", icon: Activity, badge: 0 },
                {
                  id: "announcements",
                  label: "Bulletin Board",
                  icon: Megaphone,
                  badge: data.badges.announcements,
                },
                {
                  id: "appointments",
                  label: "Appointments",
                  icon: Calendar,
                  badge: data.badges.appointments,
                },
                {
                  id: "records",
                  label: "Medical Records",
                  icon: FileText,
                  badge: data.badges.records,
                },
                { id: "profile", label: "Profile & Security", icon: User, badge: 0 },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id as PortalTab)}
                    className={`relative inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer ${
                      active
                        ? "bg-slate-900 text-white shadow-md"
                        : "bg-slate-100/90 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {item.badge > 0 && (
                      <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-extrabold">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </header>

          {/* =============================================================== */}
          {/* TAB 1: OVERVIEW                                                 */}
          {/* =============================================================== */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Quick Summary Action Cards */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-3xl bg-white/95 p-5 shadow-lg border border-white/20 flex flex-col justify-between">
                  <div className="flex items-start justify-between">
                    <div className="h-11 w-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Megaphone className="h-5 w-5" />
                    </div>
                    {data.badges.announcements > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-600 ring-1 ring-rose-500/20">
                        <Bell className="h-3 w-3" /> {data.badges.announcements} new
                      </span>
                    )}
                  </div>
                  <div className="mt-4">
                    <p className="text-2xl font-extrabold text-slate-900">
                      {data.announcements.length}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      Clinic Announcements
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("announcements")}
                    className="mt-4 w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-white py-2.5 text-xs font-bold transition cursor-pointer"
                  >
                    View Bulletin Board
                  </button>
                </div>

                <div className="rounded-3xl bg-white/95 p-5 shadow-lg border border-white/20 flex flex-col justify-between">
                  <div className="flex items-start justify-between">
                    <div className="h-11 w-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
                      <Calendar className="h-5 w-5" />
                    </div>
                    {data.badges.appointments > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-600 ring-1 ring-rose-500/20">
                        <Bell className="h-3 w-3" /> {data.badges.appointments} updated
                      </span>
                    )}
                  </div>
                  <div className="mt-4">
                    <p className="text-2xl font-extrabold text-slate-900">
                      {data.appointments.length}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      Total Appointments
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("appointments")}
                    className="mt-4 w-full rounded-xl bg-teal-600 hover:bg-teal-700 text-white py-2.5 text-xs font-bold transition cursor-pointer"
                  >
                    Book / Manage Visits
                  </button>
                </div>

                <div className="rounded-3xl bg-white/95 p-5 shadow-lg border border-white/20 flex flex-col justify-between">
                  <div className="flex items-start justify-between">
                    <div className="h-11 w-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
                      <FileText className="h-5 w-5" />
                    </div>
                    {data.badges.records > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-600 ring-1 ring-rose-500/20">
                        <Bell className="h-3 w-3" /> {data.badges.records} new
                      </span>
                    )}
                  </div>
                  <div className="mt-4">
                    <p className="text-2xl font-extrabold text-slate-900">
                      {data.records.length}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      Medical Chart Entries
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("records")}
                    className="mt-4 w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2.5 text-xs font-bold transition cursor-pointer"
                  >
                    Open Medical Records
                  </button>
                </div>

                <div className="rounded-3xl bg-white/95 p-5 shadow-lg border border-white/20 flex flex-col justify-between">
                  <div className="flex items-start justify-between">
                    <div className="h-11 w-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <HeartPulse className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      Active Patient
                    </span>
                  </div>
                  <div className="mt-4">
                    <p className="text-base font-extrabold text-slate-900 truncate">
                      {data.user.gender || "—"} · Age {data.user.age ?? "—"}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {data.user.allergies
                        ? `Allergies: ${data.user.allergies}`
                        : "No recorded allergies"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("profile")}
                    className="mt-4 w-full rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 py-2.5 text-xs font-bold transition cursor-pointer"
                  >
                    Edit Health Profile
                  </button>
                </div>
              </div>

              {/* Highlight Panels */}
              <div className="grid lg:grid-cols-12 gap-6">
                {/* Upcoming Visit & Latest Record */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-teal-600" />
                        Latest / Upcoming Appointment
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab("appointments")}
                        className="text-xs font-bold text-teal-600 hover:text-teal-700 cursor-pointer"
                      >
                        Book New →
                      </button>
                    </div>

                    {upcomingAppointment ? (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                              {upcomingAppointment.department}
                            </span>
                            <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                              {upcomingAppointment.appointmentDate} at{" "}
                              {formatTime12h(upcomingAppointment.appointmentTime)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${statusBadgeClasses(
                              upcomingAppointment.status
                            )}`}
                          >
                            {upcomingAppointment.status}
                          </span>
                        </div>
                        {upcomingAppointment.reason && (
                          <p className="text-sm text-slate-600 mt-2">
                            <span className="font-semibold text-slate-800">Visit Note:</span>{" "}
                            {upcomingAppointment.reason}
                          </p>
                        )}
                        {upcomingAppointment.status === "Declined" &&
                          upcomingAppointment.declineReason && (
                            <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                              <strong>Decline Reason:</strong>{" "}
                              {upcomingAppointment.declineReason}
                            </div>
                          )}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">
                        You have no scheduled appointments yet.
                      </p>
                    )}
                  </div>

                  <div className="rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Stethoscope className="h-4 w-4 text-sky-600" />
                        Most Recent Medical Chart
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab("records")}
                        className="text-xs font-bold text-teal-600 hover:text-teal-700 cursor-pointer"
                      >
                        All Records →
                      </button>
                    </div>

                    {data.records[0] ? (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-bold text-slate-800">
                            {data.records[0].diagnosis || "Clinical Consultation"}
                          </span>
                          <span>Logged: {data.records[0].loggedAt}</span>
                        </div>
                        {data.records[0].clinicalNotes && (
                          <p className="text-sm text-slate-700 leading-relaxed">
                            {data.records[0].clinicalNotes}
                          </p>
                        )}
                        {data.records[0].prescription && (
                          <div className="rounded-xl bg-teal-50/80 border border-teal-200/80 px-3.5 py-2.5 text-xs text-teal-900 flex items-start gap-2">
                            <Pill className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold">Rx Prescription: </span>
                              {data.records[0].prescription}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">
                        No medical chart entries recorded yet.
                      </p>
                    )}
                  </div>
                </div>

                {/* Clinic Bulletin Preview */}
                <div className="lg:col-span-5 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Megaphone className="h-4 w-4 text-amber-500" />
                        Latest Clinic Bulletin
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab("announcements")}
                        className="text-xs font-bold text-teal-600 hover:text-teal-700 cursor-pointer"
                      >
                        View All →
                      </button>
                    </div>

                    <div className="space-y-3">
                      {data.announcements.slice(0, 3).map((ann) => (
                        <div
                          key={ann.id}
                          className="rounded-2xl bg-amber-50/60 border border-amber-200/80 p-4"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${categoryBadgeClasses(
                                ann.category
                              )}`}
                            >
                              {ann.category}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium">
                              {ann.postedDate}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            {ann.isPinned && (
                              <Pin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                            )}
                            {ann.title}
                          </h3>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-3">
                            {ann.body}
                          </p>
                        </div>
                      ))}
                      {data.announcements.length === 0 && (
                        <p className="text-sm text-slate-500">
                          No clinic announcements posted yet.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-200/80 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {data.user.address || "No address on file"}
                    </span>
                    {data.user.phone && (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {data.user.phone}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: ANNOUNCEMENTS BULLETIN BOARD                             */}
          {/* =============================================================== */}
          {activeTab === "announcements" && (
            <section className="rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Clinic Announcements Bulletin
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Official advisories, clinic schedules, and updates from MixMed Staff.
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={annQuery}
                    onChange={(e) => setAnnQuery(e.target.value)}
                    placeholder="Search announcements…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3.5 py-2 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {["All", "Schedule", "Health Advisory", "General", "Urgent"].map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setAnnCategoryFilter(cat)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                        annCategoryFilter === cat
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>

              <div className="space-y-4">
                {filteredAnnouncements.map((ann) => (
                  <article
                    key={ann.id}
                    className={`rounded-2xl p-5 border transition ${
                      ann.isPinned
                        ? "bg-amber-50/70 border-amber-300/80"
                        : "bg-slate-50/90 border-slate-200/80"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        {ann.isPinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 text-white px-2.5 py-0.5 text-[11px] font-bold">
                            <Pin className="h-3 w-3" /> Pinned
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${categoryBadgeClasses(
                            ann.category
                          )}`}
                        >
                          {ann.category}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        Posted {ann.postedDate} · by {ann.authorName}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      {ann.title}
                    </h3>
                    <p className="text-sm text-slate-700 mt-1.5 leading-relaxed whitespace-pre-line">
                      {ann.body}
                    </p>
                  </article>
                ))}
                {filteredAnnouncements.length === 0 && (
                  <div className="text-center py-12 text-slate-500 text-sm">
                    No matching clinic announcements found.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* =============================================================== */}
          {/* TAB 3: APPOINTMENTS                                             */}
          {/* =============================================================== */}
          {activeTab === "appointments" && (
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Book Appointment Form */}
              <section className="lg:col-span-5 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 h-fit">
                <div className="flex items-center gap-2.5 mb-4">
                  <div className="h-10 w-10 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
                    <PlusCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Book Appointment
                    </h2>
                    <p className="text-xs text-slate-500">
                      Choose your preferred date, department, and time slot.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleBookAppointment} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Department / Service
                    </label>
                    <select
                      value={apptDept}
                      onChange={(e) => setApptDept(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Appointment Date
                      </label>
                      <input
                        type="date"
                        required
                        min={todayIso}
                        value={apptDate}
                        onChange={(e) => setApptDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Preferred Time
                      </label>
                      <input
                        type="time"
                        required
                        value={apptTime}
                        onChange={(e) => setApptTime(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Quick Time Slots
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {QUICK_TIMES.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setApptTime(slot)}
                          className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                            apptTime === slot
                              ? "bg-teal-600 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {formatTime12h(slot)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Reason for Visit / Symptoms (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={apptReason}
                      onChange={(e) => setApptReason(e.target.value)}
                      placeholder="Briefly describe symptoms, check-up purpose, or lab request…"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold py-3 text-sm shadow-lg shadow-teal-600/20 transition cursor-pointer"
                  >
                    {busy ? "Submitting Request…" : "Submit Appointment Request"}
                  </button>
                </form>
              </section>

              {/* Appointments List */}
              <section className="lg:col-span-7 rounded-3xl bg-white/95 p-6 shadow-xl border border-white/20 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      My Appointments
                    </h2>
                    <p className="text-xs text-slate-500">
                      Live status updates synced directly with Staff Console.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {["All", "Pending", "Accepted", "Done", "Declined", "Cancelled"].map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setApptFilter(st)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                            apptFilter === st
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="space-y-3.5">
                  {filteredAppointments.map((appt) => (
                    <div
                      key={appt.id}
                      className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                            {appt.department}
                          </span>
                          <div className="flex items-center gap-3 mt-0.5 text-sm font-extrabold text-slate-900">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-4 w-4 text-slate-400" />
                              {appt.appointmentDate}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-4 w-4 text-slate-400" />
                              {formatTime12h(appt.appointmentTime)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${statusBadgeClasses(
                              appt.status
                            )}`}
                          >
                            {appt.status}
                          </span>
                          {appt.status === "Pending" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleCancelAppointment(appt)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1 text-xs font-bold transition cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>

                      {appt.reason && (
                        <p className="text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">Reason:</span>{" "}
                          {appt.reason}
                        </p>
                      )}

                      {appt.handledByName && (
                        <p className="text-[11px] text-slate-500">
                          Reviewed by: <strong>{appt.handledByName}</strong>
                        </p>
                      )}

                      {appt.status === "Declined" && appt.declineReason && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                          <strong>Decline Reason:</strong> {appt.declineReason}
                        </div>
                      )}
                    </div>
                  ))}

                  {filteredAppointments.length === 0 && (
                    <div className="text-center py-12 text-slate-500 text-sm">
                      No appointments found for this filter.
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: MEDICAL RECORDS & CHARTS                                 */}
          {/* =============================================================== */}
          {activeTab === "records" && (
            <section className="rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20 space-y-6 no-print">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    My Medical Records &amp; Prescriptions
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Clinical findings, vital signs, prescriptions, and downloadable lab
                    documents.
                  </p>
                </div>

                <div className="relative w-full sm:w-80">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={recordQuery}
                    onChange={(e) => setRecordQuery(e.target.value)}
                    placeholder="Filter findings or prescriptions…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3.5 py-2 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-4">
                {filteredRecords.map((rec) => (
                  <article
                    key={rec.id}
                    className="rounded-2xl bg-slate-50 border border-slate-200/90 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
                          Chart #{rec.id} · Logged {rec.loggedAt}
                        </span>
                        <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">
                          {rec.diagnosis || "Clinical Consultation Entry"}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Attending Staff: <strong>{rec.staffName}</strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {rec.hasAttachment && (
                          <a
                            href={`/api/records/${rec.id}/attachment`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm transition"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download {rec.attachmentName || "Attachment"}
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintRecord(rec)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 px-3 py-2 text-xs font-bold transition cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print Rx Summary
                        </button>
                      </div>
                    </div>

                    {(rec.vitalsBp || rec.vitalsTemp || rec.vitalsWeight) && (
                      <div className="flex flex-wrap gap-2.5">
                        {rec.vitalsBp && (
                          <span className="rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                            BP: <strong>{rec.vitalsBp}</strong>
                          </span>
                        )}
                        {rec.vitalsTemp && (
                          <span className="rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                            Temp: <strong>{rec.vitalsTemp}</strong>
                          </span>
                        )}
                        {rec.vitalsWeight && (
                          <span className="rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                            Weight: <strong>{rec.vitalsWeight}</strong>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="grid md:grid-cols-2 gap-3.5">
                      <div className="rounded-xl bg-white border border-slate-200/80 p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Clinical Findings / Physician Notes
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                          {rec.clinicalNotes || "None recorded."}
                        </p>
                      </div>

                      <div className="rounded-xl bg-teal-50/70 border border-teal-200/80 p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-teal-800 mb-1 flex items-center gap-1.5">
                          <Pill className="h-3.5 w-3.5 text-teal-600" />
                          Prescription Profile (Rx)
                        </p>
                        <p className="text-sm text-teal-950 font-medium leading-relaxed whitespace-pre-line">
                          {rec.prescription || "No prescription issued."}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}

                {filteredRecords.length === 0 && (
                  <div className="text-center py-12 text-slate-500 text-sm">
                    No medical records match your search yet.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* =============================================================== */}
          {/* TAB 5: PROFILE & PASSWORD                                       */}
          {/* =============================================================== */}
          {activeTab === "profile" && (
            <div className="grid lg:grid-cols-12 gap-6">
              <ProfileSettingsCard
                key={`${data.user.id}-${data.user.fullName}-${data.user.birthdate ?? ""}-${data.user.gender ?? ""}-${data.user.phone ?? ""}-${data.user.bloodType ?? ""}-${data.user.allergies ?? ""}-${data.user.address ?? ""}`}
                user={data.user}
                todayIso={todayIso}
                busy={busy}
                setBusy={setBusy}
                onSaved={loadDashboard}
                notify={notify}
              />

              <section className="lg:col-span-5 rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20 h-fit">
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="h-10 w-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Change Password
                    </h2>
                    <p className="text-xs text-slate-500">
                      Protected with salted scrypt password hashing.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Current Password
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      New Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 4 characters"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold py-3 text-sm transition cursor-pointer"
                  >
                    {busy ? "Updating…" : "Update Password"}
                  </button>
                </form>
              </section>
            </div>
          )}

          {/* Printable Prescription Modal */}
          {printRecord && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl space-y-5">
                <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-teal-600">
                      MixMed Clinic · Official Clinical Summary
                    </p>
                    <h3 className="text-xl font-extrabold text-slate-900 mt-0.5">
                      {printRecord.diagnosis || "Medical Consultation Record"}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrintRecord(null)}
                    className="no-print rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-2xl p-4 border border-slate-200">
                  <div>
                    <span className="text-slate-500">Patient Name:</span>
                    <p className="font-bold text-slate-900 text-sm">{data.user.fullName}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Date Logged:</span>
                    <p className="font-bold text-slate-900 text-sm">{printRecord.loggedAt}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Age / Gender:</span>
                    <p className="font-bold text-slate-900">
                      {data.user.age ?? "—"} · {data.user.gender || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Attending Staff:</span>
                    <p className="font-bold text-slate-900">{printRecord.staffName}</p>
                  </div>
                </div>

                {(printRecord.vitalsBp ||
                  printRecord.vitalsTemp ||
                  printRecord.vitalsWeight) && (
                  <div className="text-xs text-slate-700 flex flex-wrap gap-4">
                    {printRecord.vitalsBp && (
                      <span>
                        <strong>BP:</strong> {printRecord.vitalsBp}
                      </span>
                    )}
                    {printRecord.vitalsTemp && (
                      <span>
                        <strong>Temp:</strong> {printRecord.vitalsTemp}
                      </span>
                    )}
                    {printRecord.vitalsWeight && (
                      <span>
                        <strong>Weight:</strong> {printRecord.vitalsWeight}
                      </span>
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Clinical Findings
                    </h4>
                    <p className="text-sm text-slate-800 mt-1 whitespace-pre-line">
                      {printRecord.clinicalNotes || "None"}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-teal-50 border border-teal-200 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-teal-800">
                      Rx Prescription
                    </h4>
                    <p className="text-sm font-semibold text-teal-950 mt-1 whitespace-pre-line">
                      {printRecord.prescription || "None"}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 pt-2 no-print">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    Print Document
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintRecord(null)}
                    className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    Close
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

function ProfileSettingsCard({
  user,
  todayIso,
  busy,
  setBusy,
  onSaved,
  notify,
}: {
  user: PatientProfile;
  todayIso: string;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSaved: () => Promise<void>;
  notify: (kind: "success" | "error", text: string) => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [gender, setGender] = useState(user.gender || "Male");
  const [birthdate, setBirthdate] = useState(user.birthdate || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [bloodType, setBloodType] = useState(user.bloodType || "");
  const [allergies, setAllergies] = useState(user.allergies || "");
  const [address, setAddress] = useState(user.address || "");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          gender,
          birthdate,
          phone,
          bloodType,
          allergies,
          address,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify("error", json?.error || "Failed to update profile.");
        return;
      }
      await onSaved();
      notify("success", "Profile settings saved to MySQL.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lg:col-span-7 rounded-3xl bg-white/95 p-6 sm:p-8 shadow-xl border border-white/20">
      <div className="flex items-center gap-2.5 mb-5">
        <div className="h-10 w-10 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
          <User className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            Edit Patient Profile
          </h2>
          <p className="text-xs text-slate-500">
            Changes sync across all your appointments and medical charts.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Birthdate
            </label>
            <input
              type="date"
              max={todayIso}
              value={birthdate}
              onChange={(e) => setBirthdate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Age (Auto)
              </label>
              <input
                type="text"
                readOnly
                value={computeAge(birthdate)}
                className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-600"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
              >
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Phone Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+63 9XX XXX XXXX"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Blood Type
            </label>
            <select
              value={bloodType}
              onChange={(e) => setBloodType(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
            >
              {BLOOD_TYPES.map((bt) => (
                <option key={bt} value={bt}>
                  {bt || "Not specified"}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Known Allergies
            </label>
            <input
              type="text"
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="e.g. None known"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Complete Address
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-teal-600 focus:bg-white focus:outline-none resize-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold px-6 py-3 text-sm shadow-lg shadow-teal-600/20 transition cursor-pointer"
        >
          {busy ? "Saving…" : "Save Profile Changes"}
        </button>
      </form>
    </section>
  );
}
