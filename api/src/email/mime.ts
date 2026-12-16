// Builds a MIME message (RFC 5322 / 2045) for the Gmail API: text and HTML alternatives, inline images
// referenced as cid:..., and attachments such as the .ics calendar file.
import { randomBytes } from "node:crypto";

export interface InlineImage { cid: string; filename: string; contentType: string; data: Buffer }
export interface Attachment { filename: string; contentType: string; data: Buffer }

export interface Message {
  from: string;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  inline?: InlineImage[];
  attachments?: Attachment[];
}

/** RFC 2047 encoded word for headers that are not plain ASCII (dashes, accents in names). */
export function encodeHeader(s: string): string {
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
}

/** "Name <email>", with the name encoded if needed. */
export function address(name: string, email: string): string {
  const safe = name.replace(/["\\\r\n]/g, "");
  if (!safe) return email;
  // an encoded word may not sit inside quotes, so quote only plain ASCII names
  return /^[\x20-\x7e]*$/.test(safe) ? `"${safe}" <${email}>` : `${encodeHeader(safe)} <${email}>`;
}

const wrap = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n");
const boundary = () => "=_" + randomBytes(12).toString("hex");
const noCrlf = (s: string) => s.replace(/[\r\n]+/g, " ");

function part(contentType: string, data: Buffer, extra: string[] = []): string {
  return [`Content-Type: ${contentType}`, "Content-Transfer-Encoding: base64", ...extra, "", wrap(data.toString("base64"))].join("\r\n");
}

function multipart(type: string, parts: string[]): { head: string; body: string } {
  const b = boundary();
  return { head: `multipart/${type}; boundary="${b}"`, body: parts.map(p => `--${b}\r\n${p}\r\n`).join("") + `--${b}--` };
}

export function buildMime(m: Message): string {
  const alt = multipart("alternative", [
    part("text/plain; charset=UTF-8", Buffer.from(m.text, "utf8")),
    part("text/html; charset=UTF-8", Buffer.from(m.html, "utf8")),
  ]);
  let body = alt;
  if (m.inline?.length) {
    body = multipart("related", [
      `Content-Type: ${alt.head}\r\n\r\n${alt.body}`,
      ...m.inline.map(i => part(`${i.contentType}; name="${i.filename}"`, i.data,
        [`Content-ID: <${i.cid}>`, `Content-Disposition: inline; filename="${i.filename}"`])),
    ]);
  }
  if (m.attachments?.length) {
    const inner = body;
    body = multipart("mixed", [
      `Content-Type: ${inner.head}\r\n\r\n${inner.body}`,
      ...m.attachments.map(a => part(`${a.contentType}; name="${a.filename}"`, a.data,
        [`Content-Disposition: attachment; filename="${a.filename}"`])),
    ]);
  }
  const headers = [
    `From: ${noCrlf(m.from)}`,
    `To: ${m.to.map(noCrlf).join(", ")}`,
    ...(m.cc?.length ? [`Cc: ${m.cc.map(noCrlf).join(", ")}`] : []),
    ...(m.replyTo ? [`Reply-To: ${noCrlf(m.replyTo)}`] : []),
    `Subject: ${encodeHeader(noCrlf(m.subject))}`,
    "MIME-Version: 1.0",
    `Content-Type: ${body.head}`,
  ];
  return headers.join("\r\n") + "\r\n\r\n" + body.body + "\r\n";
}
