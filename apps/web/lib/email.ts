import "server-only";

import nodemailer from "nodemailer";

/**
 * Account emails (verify your email, reset your password) from TECLER itself,
 * not from a shop. Sent through, in this order:
 * - SMTP when SMTP_USER and SMTP_PASS are set (Gmail by default: an app password
 *   on the Google account, see docs/deploy-vercel.md)
 * - Resend's API when RESEND_API_KEY is set
 * - otherwise written to the server log, so sign-up still works locally and on
 *   previews: copy the link from the log.
 */
export interface Email {
  to: string;
  subject: string;
  /** Short lines of plain text. The HTML version is built from them. */
  lines: string[];
  action: { label: string; url: string };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderEmail({ subject, lines, action }: Email) {
  const text = [...lines, "", `${action.label}: ${action.url}`, "", "TECLER"].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f5f7f6;font-family:Arial,Helvetica,sans-serif;color:#13262b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #d5dedb;border-radius:16px">
<tr><td style="padding:28px">
<p style="margin:0 0 20px;font-weight:bold;letter-spacing:2px;color:#0b3b47">TECLER</p>
<h1 style="margin:0 0 16px;font-size:20px">${escape(subject)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#3f5358">${escape(l)}</p>`).join("")}
<p style="margin:24px 0"><a href="${escape(action.url)}" style="display:inline-block;background:#0e5a6b;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${escape(action.label)}</a></p>
<p style="margin:0;font-size:12px;color:#3f5358">If the button doesn't work, copy this link into your browser:<br><span style="word-break:break-all">${escape(action.url)}</span></p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}

let smtp: ReturnType<typeof nodemailer.createTransport> | undefined;

function smtpTransport() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return undefined;
  const port = Number(process.env.SMTP_PORT || 465);
  smtp ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    // Google shows app passwords in groups of four ("abcd efgh ijkl mnop"); spaces are fine to paste.
    auth: { user, pass: pass.replace(/\s+/g, "") },
  });
  return smtp;
}

export async function sendEmail(email: Email): Promise<void> {
  const { text, html } = renderEmail(email);
  const transport = smtpTransport();
  if (transport) {
    try {
      await transport.sendMail({
        from: process.env.EMAIL_FROM || `TECLER <${process.env.SMTP_USER}>`,
        to: email.to,
        subject: email.subject,
        text,
        html,
      });
    } catch (e) {
      // Logged, not thrown: a failed email must not undo the sign-up. The person can ask again.
      console.error(`[email] SMTP could not send "${email.subject}" to ${email.to}:`, e);
    }
    return;
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email] No SMTP or Resend settings, so this email was not sent.\nTo: ${email.to}\nSubject: ${email.subject}\n${text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "TECLER <onboarding@resend.dev>",
      to: [email.to],
      subject: email.subject,
      text,
      html,
    }),
  });
  if (!res.ok) {
    // Logged, not thrown: a failed email must not undo the sign-up. The person can ask again.
    console.error(`[email] Resend refused "${email.subject}" to ${email.to}: ${res.status} ${await res.text()}`);
  }
}

export const verifyEmail = (to: string, name: string, url: string): Email => ({
  to,
  subject: "Confirm your email",
  lines: [`Hi ${name},`, "Thanks for creating your shop on TECLER. Confirm this is your email so you can always get back into your account."],
  action: { label: "Confirm my email", url },
});

export const resetPasswordEmail = (to: string, name: string, url: string): Email => ({
  to,
  subject: "Reset your password",
  lines: [`Hi ${name},`, "Someone asked to reset the password for your TECLER account. If it was you, choose a new password below. The link works for one hour.", "If it wasn't you, ignore this email and your password stays the same."],
  action: { label: "Choose a new password", url },
});
