import nodemailer, { type Transporter } from "nodemailer";
import fs from "node:fs";
import path from "node:path";

let transporter: Transporter | null = null;

export function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport(): Transporter | null {
  if (!smtpConfigured()) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      pool: true, // keep the connection warm so alerts go out instantly
      maxConnections: 3,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends via SMTP, or writes to data/outbox/ when SMTP isn't configured. */
export async function sendMail(mail: Mail): Promise<{ via: "smtp" | "outbox" }> {
  const t = getTransport();
  if (!t) {
    const dir = path.join(process.cwd(), "data", "outbox");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${mail.to.replace(/[^a-z0-9@.]/gi, "_")}.html`);
    fs.writeFileSync(file, `<!-- To: ${mail.to}\nSubject: ${mail.subject} -->\n${mail.html}`);
    console.log(`[email] SMTP not configured; wrote "${mail.subject}" for ${mail.to} to ${file}`);
    return { via: "outbox" };
  }
  await t.sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    priority: "high",
  });
  return { via: "smtp" };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderEmail(opts: {
  heading: string;
  intro: string;
  rows: [string, string][];
  ctaUrl?: string;
  ctaLabel?: string;
  extraHtml?: string;
  footer?: string;
}) {
  const rows = opts.rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;font-size:13px;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-size:14px;color:#111827;font-weight:600">${esc(v)}</td></tr>`
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Segoe UI,Helvetica,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px">
  <div style="background:#500000;color:#fff;padding:18px 24px;border-radius:10px 10px 0 0;font-weight:800;font-size:18px">Course Tracker</div>
  <div style="background:#fff;padding:24px;border-radius:0 0 10px 10px;border:1px solid #e5e7eb;border-top:none">
    <h1 style="margin:0 0 8px;font-size:22px;color:#500000">${esc(opts.heading)}</h1>
    <p style="margin:0 0 16px;color:#374151;font-size:15px;line-height:1.5">${esc(opts.intro)}</p>
    <table style="border-collapse:collapse;margin-bottom:16px">${rows}</table>
    ${opts.extraHtml ?? ""}
    ${
      opts.ctaUrl
        ? `<a href="${esc(opts.ctaUrl)}" style="display:inline-block;background:#500000;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;margin-top:8px">${esc(opts.ctaLabel ?? "Open")}</a>`
        : ""
    }
    <p style="margin:24px 0 0;color:#9ca3af;font-size:12px">${esc(opts.footer ?? "You get this email because you track this section. Manage alerts in Settings.")}</p>
  </div>
</div></body></html>`;
  const text = [opts.heading, "", opts.intro, "", ...opts.rows.map(([k, v]) => `${k}: ${v}`), "", opts.ctaUrl ?? ""].join("\n");
  return { html, text };
}
