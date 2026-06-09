import dns from "node:dns";
import nodemailer from "nodemailer";
import SMTPTransport from "nodemailer/lib/smtp-transport";
import { buildEmailVerificationUrl } from "./auth";

dns.setDefaultResultOrder("ipv4first");

const requiredMailEnvVars = [
  "MAIL_HOST",
  "MAIL_PORT",
  "MAIL_USER",
  "MAIL_PASS",
  "MAIL_FROM",
] as const;

let mailConfigValidated = false;
const SMTP_CONNECTION_TIMEOUT_MS = 10000;
const SMTP_GREETING_TIMEOUT_MS = 10000;
const SMTP_SOCKET_TIMEOUT_MS = 15000;

const getMailConfig = () => {
  const missingVars = requiredMailEnvVars.filter((envVar) => !process.env[envVar]);

  if (missingVars.length > 0) {
    console.error("[mailer] Missing mail configuration", {
      missingVars,
    });
    throw new Error(`Missing mail configuration: ${missingVars.join(", ")}`);
  }

  const mailConfig = {
    host: process.env.MAIL_HOST as string,
    port: Number(process.env.MAIL_PORT) || 587,
    secure: process.env.MAIL_SECURE === "true",
    user: process.env.MAIL_USER as string,
    pass: process.env.MAIL_PASS as string,
    from: process.env.MAIL_FROM as string,
  };

  if (!mailConfigValidated) {
    console.info("[mailer] Mail transport configuration loaded", {
      host: mailConfig.host,
      port: mailConfig.port,
      secure: mailConfig.secure,
      from: mailConfig.from,
    });
    mailConfigValidated = true;
  }

  return mailConfig;
};

export const sendVerificationEmail = async (
  email: string,
  token: string,
): Promise<void> => {
  const mailConfig = getMailConfig();
  const verificationUrl = buildEmailVerificationUrl(token, email);
  const transportOptions: SMTPTransport.Options = {
    host: mailConfig.host,
    port: mailConfig.port,
    secure: mailConfig.secure,
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: {
      user: mailConfig.user,
      pass: mailConfig.pass,
    },
  };
  const transporter = nodemailer.createTransport(transportOptions);

  try {
    await transporter.sendMail({
      from: mailConfig.from,
      to: email,
      subject: "Verify your email",
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
          <h2>Verify your email</h2>
          <p>Thanks for signing up.</p>
          <p>Click the button below to verify your email address:</p>
          <a
            href="${verificationUrl}"
            style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;text-decoration:none;border-radius:8px;"
          >
            Verify Email
          </a>
          <p style="margin-top:16px;">
            If the button does not work, use this link:
          </p>
          <p>${verificationUrl}</p>
        </div>
      `,
    });
  } catch (error) {
    console.error("[mailer] Failed to send verification email", {
      email,
      host: mailConfig.host,
      port: mailConfig.port,
      secure: mailConfig.secure,
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
      error,
    });
    throw error;
  }
};
