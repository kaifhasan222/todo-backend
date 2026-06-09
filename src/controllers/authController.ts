import bcrypt from "bcryptjs";
import { Request, Response } from "express";
import { randomUUID } from "crypto";

import { PublicUser, User } from "../types/user";
import { AuthRequest } from "../types/auth";
import { prisma } from "../config/prisma";
import {
  clearRefreshTokenCookie,
  generateOtpCode,
  getOtpExpiryDate,
  getRefreshExpiryDate,
  hashOtp,
  hashToken,
  issueAccessToken,
  issueRefreshToken,
  OtpPurpose,
  sanitizeUser,
  setRefreshTokenCookie,
  validateEmail,
  validateName,
  validateOtpFormat,
  validatePassword,
  verifyRefreshToken,
} from "../utils/auth";
import { Role } from "../generated/prisma/enums";
import { isEmailVerificationEnabled, sendOtpEmail } from "../utils/mailer";

const OTP_MAX_ATTEMPTS = 5;
const PASSWORD_RESET_EMAIL_RESPONSE_MESSAGE =
  "If an account with that email exists, a password reset code has been sent.";
const EMAIL_AUTH_DISABLED_RESPONSE = {
  message:
    "Password reset by email is currently disabled. Please contact support or try again later.",
  code: "EMAIL_AUTH_DISABLED",
};

const logPrismaError = (context: string, error: unknown) => {
  const maybePrismaError = error as { code?: string; message?: string };
  const isConnectivityError =
    typeof maybePrismaError?.code === "string" && maybePrismaError.code === "P1001";

  console.error(`[auth] ${context}`, {
    prismaCode: maybePrismaError?.code,
    isConnectivityError,
    message: maybePrismaError?.message,
    error,
  });
};

const findUserByEmail = async (email: string): Promise<User | undefined> => {
  try {
    const result = await prisma.users.findUnique({
      where: {
        email: email.toLowerCase(),
      },
    });
    return result || undefined;
  } catch (error) {
    logPrismaError("Failed to fetch user by email", error);
    throw error;
  }
};

const createSessionAndTokens = async (user: PublicUser) => {
  const sessionId = randomUUID();
  const accessToken = issueAccessToken(user);
  const refreshToken = issueRefreshToken(user, sessionId);

  await prisma.refresh_sessions.create({
    data: {
      id: sessionId,
      user_id: user.id,
      token_hash: hashToken(refreshToken),
      expires_at: getRefreshExpiryDate(),
    },
  });

  return { accessToken, refreshToken };
};

const sendAuthOtp = async (
  user: Pick<User, "id" | "email">,
  purpose: OtpPurpose,
): Promise<boolean> => {
  const normalizedEmail = user.email.trim().toLowerCase();
  const otp = generateOtpCode();

  await prisma.auth_otp_codes.upsert({
    where: {
      email_purpose: {
        email: normalizedEmail,
        purpose,
      },
    },
    create: {
      user_id: user.id,
      email: normalizedEmail,
      purpose,
      otp_hash: hashOtp(normalizedEmail, purpose, otp),
      expires_at: getOtpExpiryDate(),
      attempts: 0,
    },
    update: {
      user_id: user.id,
      otp_hash: hashOtp(normalizedEmail, purpose, otp),
      expires_at: getOtpExpiryDate(),
      attempts: 0,
    },
  });

  try {
    await sendOtpEmail(normalizedEmail, otp, purpose);
    return true;
  } catch (error) {
    console.error("[auth] OTP email delivery failed", {
      email: normalizedEmail,
      purpose,
      error,
    });
    return false;
  }
};

const verifyAuthOtp = async (
  email: string,
  otp: string,
  purpose: OtpPurpose,
) => {
  const normalizedEmail = email.trim().toLowerCase();
  const otpRecord = await prisma.auth_otp_codes.findUnique({
    where: {
      email_purpose: {
        email: normalizedEmail,
        purpose,
      },
    },
  });

  if (!otpRecord) {
    return {
      ok: false as const,
      status: 400,
      message: "Invalid OTP",
      code: "INVALID_OTP",
    };
  }

  if (otpRecord.expires_at < new Date()) {
    await prisma.auth_otp_codes.delete({
      where: { id: otpRecord.id },
    });

    return {
      ok: false as const,
      status: 400,
      message: "OTP expired",
      code: "OTP_EXPIRED",
    };
  }

  if (otpRecord.attempts >= OTP_MAX_ATTEMPTS) {
    await prisma.auth_otp_codes.delete({
      where: { id: otpRecord.id },
    });

    return {
      ok: false as const,
      status: 429,
      message: "Too many incorrect OTP attempts. Request a new code.",
      code: "OTP_ATTEMPTS_EXCEEDED",
    };
  }

  const expectedHash = hashOtp(normalizedEmail, purpose, otp.trim());

  if (otpRecord.otp_hash !== expectedHash) {
    await prisma.auth_otp_codes.update({
      where: { id: otpRecord.id },
      data: {
        attempts: {
          increment: 1,
        },
      },
    });

    return {
      ok: false as const,
      status: 400,
      message: "Invalid OTP",
      code: "INVALID_OTP",
    };
  }

  await prisma.auth_otp_codes.delete({
    where: { id: otpRecord.id },
  });

  return {
    ok: true as const,
    userId: otpRecord.user_id,
  };
};

const signInUser = async (user: User, res: Response, message: string) => {
  const publicUser = sanitizeUser(user);
  const { accessToken, refreshToken } = await createSessionAndTokens(publicUser);

  setRefreshTokenCookie(res, refreshToken);

  return res.json({
    message,
    user: publicUser,
    accessToken,
  });
};

export const register = async (req: Request, res: Response) => {
  const { name, email, password } = req.body;

  const nameError = validateName(name);
  const emailError = validateEmail(email);
  const passwordError = validatePassword(password);

  if (nameError || emailError || passwordError) {
    return res.status(400).json({
      message: nameError || emailError || passwordError,
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();
  const existingUser = await findUserByEmail(normalizedEmail);
  const emailVerificationEnabled = isEmailVerificationEnabled();

  if (existingUser?.is_email_verified) {
    return res.status(400).json({
      message: "User already exists",
    });
  }

  let user = existingUser;

  if (user) {
    const hashPassword = await bcrypt.hash(password, 10);
    user = await prisma.users.update({
      where: { id: user.id },
      data: {
        name: normalizedName,
        password: hashPassword,
      },
    });
  } else {
    const hashPassword = await bcrypt.hash(password, 10);

    try {
      user = await prisma.users.create({
        data: {
          name: normalizedName,
          email: normalizedEmail,
          password: hashPassword,
          role: Role.USER,
          is_email_verified: !emailVerificationEnabled,
          email_verified_at: emailVerificationEnabled ? null : new Date(),
        },
      });
    } catch (error) {
      logPrismaError("Failed to create user during registration", error);
      throw error;
    }
  }

  if (!emailVerificationEnabled) {
    return signInUser(user, res, "User registered successfully");
  }

  const emailSent = await sendAuthOtp(user, "REGISTER");

  if (!emailSent) {
    return res.status(200).json({
      message: "Account created, but we could not send the OTP email. Please try again.",
      code: "OTP_EMAIL_SEND_FAILED",
      email: user.email,
    });
  }

  return res.status(existingUser ? 200 : 201).json({
    message: "OTP sent to your email. Enter the 6-digit code to finish registration.",
    code: "OTP_REQUIRED",
    email: user.email,
  });
};

export const login = async (req: Request, res: Response) => {
  const { email, password } = req.body;

  const emailError = validateEmail(email);
  const passwordError = validatePassword(password);

  if (emailError || passwordError) {
    return res.status(400).json({
      message: emailError || passwordError,
    });
  }

  const validUser = await findUserByEmail(email.trim().toLowerCase());

  if (!validUser) {
    return res.status(404).json({
      message: "user Not Found !",
    });
  }

  const isPasswordMatch = await bcrypt.compare(password, validUser.password);

  if (!isPasswordMatch) {
    return res.status(401).json({ message: "Invalid Password" });
  }

  if (!isEmailVerificationEnabled()) {
    return signInUser(validUser, res, "login successful");
  }

  const emailSent = await sendAuthOtp(validUser, "LOGIN");

  if (!emailSent) {
    return res.status(200).json({
      message: "Password accepted, but we could not send the login OTP. Please try again.",
      code: "OTP_EMAIL_SEND_FAILED",
      email: validUser.email,
    });
  }

  return res.json({
    message: "OTP sent to your email. Enter the 6-digit code to sign in.",
    code: "LOGIN_OTP_REQUIRED",
    email: validUser.email,
  });
};

export const verifyOtp = async (req: Request, res: Response) => {
  if (!isEmailVerificationEnabled()) {
    return res.status(400).json(EMAIL_AUTH_DISABLED_RESPONSE);
  }

  const { email, otp, purpose } = req.body;

  const emailError = validateEmail(email);
  const otpError = validateOtpFormat(otp);
  const otpPurpose = purpose as OtpPurpose;

  if (emailError || otpError) {
    return res.status(400).json({
      message: emailError || otpError,
    });
  }

  if (!["REGISTER", "LOGIN"].includes(otpPurpose)) {
    return res.status(400).json({
      message: "Invalid OTP purpose",
    });
  }

  const otpResult = await verifyAuthOtp(email, otp, otpPurpose);

  if (!otpResult.ok) {
    return res.status(otpResult.status).json({
      message: otpResult.message,
      code: otpResult.code,
    });
  }

  let user = await prisma.users.findUnique({
    where: { id: otpResult.userId },
  });

  if (!user) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  if (!user.is_email_verified) {
    user = await prisma.users.update({
      where: { id: user.id },
      data: {
        is_email_verified: true,
        email_verified_at: new Date(),
      },
    });
  }

  return signInUser(user, res, "OTP verified successfully. You are now signed in.");
};

export const forgotPassword = async (req: Request, res: Response) => {
  if (!isEmailVerificationEnabled()) {
    return res.status(400).json(EMAIL_AUTH_DISABLED_RESPONSE);
  }

  const { email } = req.body;

  const emailError = validateEmail(email);

  if (emailError) {
    return res.status(400).json({
      message: emailError,
    });
  }

  const user = await findUserByEmail(email.trim().toLowerCase());

  if (!user) {
    return res.json({
      message: PASSWORD_RESET_EMAIL_RESPONSE_MESSAGE,
    });
  }

  const emailSent = await sendAuthOtp(user, "PASSWORD_RESET");

  if (!emailSent) {
    return res.status(200).json({
      message: "We could not send the password reset OTP. Please try again later.",
      code: "PASSWORD_RESET_EMAIL_SEND_FAILED",
    });
  }

  return res.json({
    message: PASSWORD_RESET_EMAIL_RESPONSE_MESSAGE,
    email: user.email,
  });
};

export const resetPassword = async (req: Request, res: Response) => {
  if (!isEmailVerificationEnabled()) {
    return res.status(400).json(EMAIL_AUTH_DISABLED_RESPONSE);
  }

  const { email, otp } = req.body;
  const password = req.body.password ?? req.body.newPassword;

  const emailError = validateEmail(email);
  const otpError = validateOtpFormat(otp);
  const passwordError = validatePassword(password);

  if (emailError || otpError || passwordError) {
    return res.status(400).json({
      message: emailError || otpError || passwordError,
    });
  }

  const otpResult = await verifyAuthOtp(email, otp, "PASSWORD_RESET");

  if (!otpResult.ok) {
    return res.status(otpResult.status).json({
      message: otpResult.message,
      code: otpResult.code,
    });
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await prisma.users.update({
    where: { id: otpResult.userId },
    data: {
      password: hashedPassword,
      is_email_verified: true,
      email_verified_at: new Date(),
    },
  });

  await prisma.refresh_sessions.deleteMany({
    where: {
      user_id: user.id,
    },
  });

  clearRefreshTokenCookie(res);

  return signInUser(
    user,
    res,
    "Password reset successfully. You are now signed in.",
  );
};

export const refreshAccessToken = async (req: Request, res: Response) => {
  const refreshToken = req.cookies.refreshToken as string | undefined;

  if (!refreshToken) {
    return res.status(401).json({
      message: "Unauthorized -No refresh token",
    });
  }

  try {
    const decoded = verifyRefreshToken(refreshToken);
    const session = await prisma.refresh_sessions.findUnique({
      where: { id: decoded.sessionId },
    });

    if (!session) {
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message: "Unauthorized - Session not found",
      });
    }

    if (session.token_hash !== hashToken(refreshToken)) {
      await prisma.refresh_sessions.delete({
        where: { id: session.id },
      });
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message: "Unauthorized -Refresh token mismatch",
      });
    }

    if (session.expires_at < new Date()) {
      await prisma.refresh_sessions.delete({
        where: { id: session.id },
      });
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message: "Unauthorized - Refresh token expired",
      });
    }

    const user = await prisma.users.findUnique({
      where: { id: decoded.id },
    });

    if (!user) {
      await prisma.refresh_sessions.delete({
        where: { id: session.id },
      });
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message: "Unauthorized - User not found",
      });
    }

    const publicUser = sanitizeUser(user);
    const newAccessToken = issueAccessToken(publicUser);
    const newRefreshToken = issueRefreshToken(publicUser, session.id);

    await prisma.refresh_sessions.update({
      where: { id: session.id },
      data: {
        token_hash: hashToken(newRefreshToken),
        expires_at: getRefreshExpiryDate(),
      },
    });
    setRefreshTokenCookie(res, newRefreshToken);

    return res.json({
      accessToken: newAccessToken,
    });
  } catch {
    clearRefreshTokenCookie(res);
    return res.status(401).json({
      message: "Unauthroized-  Invalid refresh token",
    });
  }
};

export const me = async (req: AuthRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  const user = await prisma.users.findUnique({
    where: { id: req.user.id },
  });

  if (!user) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  return res.json({
    user: sanitizeUser(user),
  });
};

export const logout = async (req: Request, res: Response) => {
  const refreshToken = req.cookies.refreshToken as string | undefined;

  if (refreshToken) {
    try {
      const decoded = verifyRefreshToken(refreshToken);
      await prisma.refresh_sessions.deleteMany({
        where: {
          id: decoded.sessionId,
          user_id: decoded.id,
        },
      });
    } catch {
      // Even if the token is invalid, clearing the cookie is enough for logout.
    }
  }

  clearRefreshTokenCookie(res);
  return res.json({
    message: "Logout successful",
  });
};

export const verifyEmail = async (_req: Request, res: Response) =>
  res.status(410).json({
    message: "Email link verification has been replaced by 6-digit OTP.",
  });

export const resendVerificationEmail = async (req: Request, res: Response) => {
  if (!isEmailVerificationEnabled()) {
    return res.status(400).json({
      message: "Email verification is currently disabled",
    });
  }

  const { email } = req.body;
  const emailError = validateEmail(email);

  if (emailError) {
    return res.status(400).json({
      message: emailError,
    });
  }

  const user = await findUserByEmail(email.trim().toLowerCase());

  if (!user) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  if (user.is_email_verified) {
    return res.status(400).json({
      message: "Email is already verified",
    });
  }

  const emailSent = await sendAuthOtp(user, "REGISTER");

  if (!emailSent) {
    return res.status(200).json({
      message: "We could not send the OTP email. Please try again.",
      code: "OTP_EMAIL_SEND_FAILED",
      email: user.email,
    });
  }

  return res.json({
    message: "OTP sent to your email",
    code: "OTP_REQUIRED",
    email: user.email,
  });
};
