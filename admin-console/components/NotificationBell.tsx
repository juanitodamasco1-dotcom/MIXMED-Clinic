"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, X } from "lucide-react";

type Notice = { id: string; action: string; actorName: string; resourceId: string; createdAt: string; unread: boolean };
type Feed = { notifications: Notice[]; unreadCount: number; readThrough: string | null };
const descriptions: Record<string, string> = {
  "patient.register": "registered a new patient account",
  "appointment.create": "requested an appointment",
  "appointment.cancel": "cancelled an appointment",
  "appointment.approve": "approved the suggested schedule",
  "appointment.decline": "declined the suggested schedule; another schedule is needed",
  "appointment.suggest": "suggested an appointment schedule",
  "appointment.status": "updated an appointment",
  "appointment.complete": "completed an appointment",
  "record.create": "added a medical record",
  "announcement.create": "posted a clinic announcement",
};

export default function NotificationBell() {
  const [feed, setFeed] = useState<Feed>({ notifications: [], unreadCount: 0, readThrough: null });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const next: Feed = await response.json();
      if (!signal?.aborted) { setFeed(next); setError(""); }
    } catch {
      if (!signal?.aborted) setError("Notifications could not update. Retrying automatically.");
    }
  }, []);
  useEffect(() => {
    let current: AbortController | undefined;
    const update = () => { current?.abort(); current = new AbortController(); void refresh(current.signal); };
    update();
    const timer = setInterval(update, 5000);
    window.addEventListener("focus", update);
    return () => { current?.abort(); clearInterval(timer); window.removeEventListener("focus", update); };
  }, [refresh]);
  async function markRead() {
    if (!feed.readThrough) return;
    setBusy(true);
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ readThrough: feed.readThrough }),
      });
      if (!response.ok) throw new Error();
      await refresh();
    } catch { setError("Could not mark notifications read. Please try again."); }
    finally { setBusy(false); }
  }
  return (
    <div className="relative">
      <button type="button" aria-label={`Notifications${feed.unreadCount ? `, ${feed.unreadCount} unread` : ""}`} aria-expanded={open} aria-controls="staff-notifications" onClick={() => setOpen(value => !value)} className="relative inline-flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm font-bold text-sky-900 ring-1 ring-sky-200">
        <Bell className="h-4 w-4" /> Notifications
        {feed.unreadCount > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs text-white">{feed.unreadCount > 99 ? "99+" : feed.unreadCount}</span>}
      </button>
      {open && <section id="staff-notifications" aria-label="Staff notifications" className="absolute left-0 z-40 mt-2 w-[min(24rem,85vw)] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:left-auto sm:right-0">
        <div className="flex items-center justify-between gap-2 border-b p-3">
          <h2 className="font-bold">Notifications</h2>
          <button type="button" disabled={busy || !feed.unreadCount} onClick={markRead} className="text-xs font-bold text-sky-700 disabled:opacity-40">{busy ? "Saving…" : "Mark all read"}</button>
          <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {error && <p role="status" className="p-3 text-xs text-rose-700">{error}</p>}
          {!feed.notifications.length && <p className="p-4 text-sm text-slate-500">No notifications yet.</p>}
          <ul>{feed.notifications.map(notice => <li key={notice.id} className={`border-b p-3 text-sm ${notice.unread ? "bg-sky-50" : "bg-white"}`}>
            <p><strong>{notice.actorName}</strong> {descriptions[notice.action] || "posted an update"}.{notice.action.startsWith("appointment.") && <span className="font-semibold"> Appointment #{notice.resourceId}</span>}</p>
            <time dateTime={notice.createdAt} className="mt-1 block text-xs text-slate-500">{new Date(notice.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</time>
          </li>)}</ul>
        </div>
        <p className="p-2 text-center text-xs text-slate-500">Latest 50 updates · Refreshes every 5 seconds</p>
      </section>}
    </div>
  );
}
