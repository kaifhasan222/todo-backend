import { buildEmailVerificationUrl, buildPasswordResetUrl, OtpPurpose } from "./auth";

const requiredMailEnvVars = [
  "RESEND_API_KEY",
  "MAIL_FROM",
] as const;

let mailConfigValidated = false;
const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10000;

export const isEmailVerificationEnabled = (): boolean =>
  process.env.EMAIL_VERIFICATION_ENABLED === "true";

const getMailConfig = () => {
  const missingVars = requiredMailEnvVars.filter((envVar) => !process.env[envVar]);

  if (missingVars.length > 0) {
    console.error("[mailer] Missing mail configuration", {
      missingVars,
    });
    throw new Error(`Missing mail configuration: ${missingVars.join(", ")}`);
  }

  const mailConfig = {
    apiKey: process.env.RESEND_API_KEY as string,
    from: process.env.MAIL_FROM as string,
  };

  if (!mailConfigValidated) {
    console.info("[mailer] Resend mail configuration loaded", {
      provider: "resend",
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
  if (!isEmailVerificationEnabled()) {
    console.info("[mailer] Email sending skipped because verification is disabled", {
      email,
      verificationUrl: buildEmailVerificationUrl(token, email),
    });
    return;
  }

  const mailConfig = getMailConfig();
  const verificationUrl = buildEmailVerificationUrl(token, email);

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mailConfig.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: mailConfig.from,
        to: [email],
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
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Resend API error (${response.status}): ${errorBody || "Unknown error"}`,
      );
    }
  } catch (error) {
    console.error("[mailer] Failed to send verification email", {
      email,
      provider: "resend",
      timeoutMs: RESEND_TIMEOUT_MS,
      error,
    });
    throw error;
  }
};


export const sendPasswordResetEmail = async (
  email: string,
  token: string,
): Promise<void> => {
  const mailConfig = getMailConfig();
  const resetUrl = buildPasswordResetUrl(token);

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mailConfig.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: mailConfig.from,
        to: [email],
        subject: "Reset your password",
        html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
          <h2>Reset your password</h2>
          <p>We received a request to reset your password.</p>
          <p>Click the button below to choose a new password:</p>
          <a
            href="${resetUrl}"
            style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;text-decoration:none;border-radius:8px;"
          >
            Reset Password
          </a>
          <p style="margin-top:16px;">
            If the button does not work, use this link:
          </p>
          <p>${resetUrl}</p>
          <p>This link will expire in 1 hour.</p>
          <p>If you did not request this, you can safely ignore this email.</p>
        </div>
        `,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Resend API error (${response.status}): ${errorBody || "Unknown error"}`,
      );
    }
  } catch (error) {
    console.error("[mailer] Failed to send password reset email", {
      email,
      provider: "resend",
      timeoutMs: RESEND_TIMEOUT_MS,
      error,
    });
    throw error;
  }
};

const otpMailCopy: Record<OtpPurpose, { subject: string; heading: string; intro: string }> = {
  REGISTER: {
    subject: "Verify your account",
    heading: "Verify your account",
    intro: "Use this code to finish creating your account.",
  },
  LOGIN: {
    subject: "Your login code",
    heading: "Your login code",
    intro: "Use this code to complete your sign in.",
  },
  PASSWORD_RESET: {
    subject: "Your password reset code",
    heading: "Reset your password",
    intro: "Use this code to choose a new password.",
  },
};

export const sendOtpEmail = async (
  email: string,
  otp: string,
  purpose: OtpPurpose,
): Promise<void> => {
  const mailConfig = getMailConfig();
  const copy = otpMailCopy[purpose];

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mailConfig.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: mailConfig.from,
        to: [email],
        subject: copy.subject,
        html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
          <h2>${copy.heading}</h2>
          <p>${copy.intro}</p>
          <p style="font-size:28px;font-weight:700;letter-spacing:8px;margin:20px 0;">${otp}</p>
          <p>This code will expire in 10 minutes.</p>
          <p>If you did not request this, you can safely ignore this email.</p>
        </div>
        `,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Resend API error (${response.status}): ${errorBody || "Unknown error"}`,
      );
    }
  } catch (error) {
    console.error("[mailer] Failed to send OTP email", {
      email,
      purpose,
      provider: "resend",
      timeoutMs: RESEND_TIMEOUT_MS,
      error,
    });
    throw error;
  }
};
