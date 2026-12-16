export class InputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export async function readJson(request: Request, limit = 32 * 1024): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new InputError("Use application/json for this request.", 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new InputError("A JSON object is required.");
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new InputError("Request is too large.", 413); }
    parts.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch { throw new InputError("A valid JSON object is required."); }
}

export function text(value: unknown, name: string, max: number, required = false): string {
  if (value === null || value === undefined) value = "";
  if (typeof value !== "string") throw new InputError(`${name} must be text.`);
  const result = value.trim();
  if ((required && !result) || result.length > max || result.includes("\0")) {
    throw new InputError(`${name} is required and must be at most ${max} characters.`);
  }
  return result;
}

export function positiveId(value: unknown, name = "ID"): number {
  if ((typeof value !== "number" && typeof value !== "string") || !/^[1-9]\d*$/.test(String(value))) {
    throw new InputError(`Invalid ${name}.`);
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id > 4294967295) throw new InputError(`Invalid ${name}.`);
  return id;
}

export function dateOnly(value: string, name = "Date"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError(`Invalid ${name}.`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new InputError(`Invalid ${name}.`);
  return value;
}

export function manilaDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const DEPARTMENTS = new Set(["General Consultation", "Internal Medicine", "Pediatrics & Family Care", "Laboratory & Diagnostics", "Cardiology & Vitals", "Dental & Oral Care", "Follow-Up Consultation"]);

export function appointmentSchedule(date: string, time: string, now = new Date()): void {
  dateOnly(date, "appointment date");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new InputError("Invalid appointment time.");
  if (new Date(`${date}T${time}:00+08:00`).getTime() <= now.getTime()) throw new InputError("Please choose a future appointment date and time.");
}

export function emailAddress(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email) || email.split("@")[0].length > 64 || email.startsWith(".") || email.includes("..") || email.split("@")[0].endsWith(".")) throw new InputError("Please enter a valid email address.");
  return email;
}
