import nodemailer from "nodemailer";

export type MailPurpose = "signup" | "reset";

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

function getSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST ?? "").trim();
  const portRaw = (process.env.SMTP_PORT ?? "").trim();
  const secureRaw = (process.env.SMTP_SECURE ?? "").trim().toLowerCase();
  const user = (process.env.SMTP_USER ?? "").trim();
  const pass = (process.env.SMTP_PASS ?? "").replace(/\s+/g, "").trim();

  if (!host || !user || !pass) return null;

  const port = Number(portRaw) || 587;
  const secure = secureRaw === "true" || port === 465;
  return { host, port, secure, user, pass };
}

export function isSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

export async function sendVerificationEmail(options: {
  to: string;
  purpose: MailPurpose;
  code: string;
  recipientName?: string;
}): Promise<void> {
  const smtp = getSmtpConfig();
  if (!smtp) {
    throw new Error(
      "SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, and SMTP_PASS in .env.local."
    );
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  const greeting = options.recipientName
    ? `Hello ${options.recipientName},`
    : "Hello,";

  const subject =
    options.purpose === "signup"
      ? "Verify your JDJS University Equipment System account"
      : "Password Reset Code — JDJS University Equipment System";

  const actionText =
    options.purpose === "signup"
      ? "Use the 6-digit verification code below to complete your sign up:"
      : "Use the 6-digit verification code below to reset your password:";

  await transporter.sendMail({
    from: `"JDJS University Equipment System" <${smtp.user}>`,
    to: options.to,
    subject,
    text: `${greeting}\n\n${actionText}\n\n${options.code}\n\nThis code expires in 10 minutes.\n\n— JDJS University Equipment Control Office`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <h2 style="margin: 0 0 8px; color: #111c2d;">JDJS University — Equipment System</h2>
        <p style="color: #334155; font-size: 14px;">${greeting}</p>
        <p style="color: #334155; font-size: 14px;">${actionText}</p>
        <div style="margin: 20px 0; padding: 16px; border-radius: 10px; background: #111c2d; text-align: center;">
          <span style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #dca03a;">${options.code}</span>
        </div>
        <p style="color: #64748b; font-size: 12px;">This code expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });
}
