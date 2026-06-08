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

const getMailConfig = () => {
  const missingVars = requiredMailEnvVars.filter((envVar) => !process.env[envVar]);

  if (missingVars.length > 0) {
    throw new Error(`Missing mail configuration: ${missingVars.join(", ")}`);
  }

  return {
    host: process.env.MAIL_HOST as string,
    port: Number(process.env.MAIL_PORT) || 587,
    secure: process.env.MAIL_SECURE === "true",
    user: process.env.MAIL_USER as string,
    pass: process.env.MAIL_PASS as string,
    from: process.env.MAIL_FROM as string,
  };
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
    auth: {
      user: mailConfig.user,
      pass: mailConfig.pass,
    },
  };
  const transporter = nodemailer.createTransport(transportOptions);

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
};
