import { InputError, text } from "./validation";

export const MAX_ATTACHMENT_BYTES = 500 * 1024;
const ALLOWED_MIMES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain"]);

export function decodeAttachment(data: string, mime: string): Buffer {
  if (data.startsWith("data:")) {
    const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(data);
    if (!match || match[1] !== mime) throw new InputError("Attachment format does not match its file type.");
  }
  if (!ALLOWED_MIMES.has(mime)) throw new InputError("Supported files: PDF, PNG, JPEG, WebP and plain text.");
  const bytes = decodeBase64(data);
  const signatureMatches = mime === "application/pdf" ? bytes.subarray(0, 5).toString() === "%PDF-"
    : mime === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : mime === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : mime === "image/webp" ? bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP"
    : !bytes.includes(0) && Buffer.from(bytes.toString("utf8")).equals(bytes);
  if (!signatureMatches) throw new InputError("Attachment contents do not match the selected file type.");
  return bytes;
}

function decodeBase64(data: string): Buffer {
  let base64 = data;
  if (data.startsWith("data:")) {
    const match = /^data:[^,]{0,200};base64,([A-Za-z0-9+/]*={0,2})$/.exec(data);
    if (!match) throw new InputError("Invalid attachment encoding.");
    base64 = match[1];
  }
  if (!base64 || base64.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    throw new InputError("Invalid or oversized attachment.");
  }
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES || bytes.toString("base64") !== base64) throw new InputError("Invalid or oversized attachment.");
  return bytes;
}

export function attachmentFilename(value: unknown): string {
  const name = text(value, "Attachment filename", 255, true);
  if (/[\x00-\x1f\x7f/\\]/.test(name)) throw new InputError("Invalid attachment filename.");
  return name;
}

export function attachmentResponse(data: string, mime: string, filename: string): Response {
  let bytes: Buffer;
  try { bytes = decodeAttachment(data, mime); }
  catch (err) {
    if (!(err instanceof InputError)) throw err;
    // Older uploads accepted arbitrary MIME types. Preserve those downloads as
    // inert binary attachments while keeping the upload path strict.
    bytes = decodeBase64(data);
    mime = "application/octet-stream";
  }
  const fallback = filename.replace(/[^\x20-\x7e]|["\\/]/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": mime,
    "Content-Disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
    "Content-Length": String(bytes.byteLength),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
