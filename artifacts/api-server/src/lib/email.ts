import nodemailer from "nodemailer";
import { logger } from "./logger.js";

function createTransporter() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  const host = process.env.EMAIL_HOST;
  const port = process.env.EMAIL_PORT ? Number(process.env.EMAIL_PORT) : undefined;

  if (!user || !pass) return null;

  // Custom SMTP host (e.g. SendGrid, Mailgun, etc.)
  if (host) {
    return nodemailer.createTransport({
      host,
      port: port ?? 587,
      secure: (port ?? 587) === 465,
      auth: { user, pass },
    });
  }

  // Gmail — use explicit SMTP settings (more reliable than service shorthand)
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
  });
}

export async function sendOtpEmail(
  toEmail: string,
  toName: string,
  otpCode: string,
): Promise<void> {
  const transporter = createTransporter();
  const from = process.env.EMAIL_USER || "noreply@tradershub.com";

  const html = `
    <div style="font-family:'IBM Plex Sans',Arial,sans-serif;max-width:480px;margin:0 auto;background:#0d0e12;color:#f0f0f0;border-radius:12px;overflow:hidden;">
      <div style="background:#ff444f;padding:24px 32px;">
        <h1 style="margin:0;font-size:22px;font-weight:700;color:#fff;letter-spacing:-0.5px;">TradersHub</h1>
        <p style="margin:4px 0 0;font-size:13px;color:rgba(255,255,255,0.8);">Your professional trading terminal</p>
      </div>
      <div style="padding:32px;">
        <h2 style="margin:0 0 8px;font-size:20px;font-weight:600;">Verify your email</h2>
        <p style="color:#999;margin:0 0 24px;font-size:14px;">Hi ${toName}, use the code below to verify your TradersHub account. It expires in <strong style="color:#f0f0f0;">15 minutes</strong>.</p>
        <div style="background:#1a1c23;border:1px solid #2a2d38;border-radius:8px;padding:28px;text-align:center;margin-bottom:24px;">
          <p style="margin:0 0 8px;font-size:12px;color:#666;text-transform:uppercase;letter-spacing:2px;">Verification Code</p>
          <span style="font-size:40px;font-weight:700;letter-spacing:14px;color:#ff444f;font-family:monospace;">${otpCode}</span>
        </div>
        <p style="color:#666;font-size:13px;margin:0;">Never share this code with anyone. TradersHub will never ask for it by phone or email.</p>
      </div>
      <div style="padding:16px 32px;border-top:1px solid #1a1c23;">
        <p style="color:#444;font-size:11px;margin:0;">This email was sent to ${toEmail} because you created a TradersHub account.</p>
      </div>
    </div>
  `;

  if (!transporter) {
    logger.warn({ toEmail }, "EMAIL_USER/EMAIL_PASS not configured — OTP not sent via email");
    return false;
  }

  try {
    await transporter.sendMail({
      from: `"TradersHub" <${from}>`,
      to: toEmail,
      subject: `${otpCode} — Your TradersHub verification code`,
      html,
    });
    logger.info({ toEmail }, "OTP email sent successfully");
    return true;
  } catch (err) {
    logger.error({ err, toEmail }, "Failed to send OTP email — check EMAIL_USER/EMAIL_PASS/EMAIL_HOST credentials");
    return false;
  }
}
