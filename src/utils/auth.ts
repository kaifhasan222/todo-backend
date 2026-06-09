import jwt, { SignOptions } from "jsonwebtoken";
import { Response } from "express";
import { createHash, randomBytes, randomInt } from "crypto";

import { PublicUser, User } from "../types/user";
import { RefreshTokenPayload, AuthTokenPayload } from "../types/auth";

export type OtpPurpose = "REGISTER" | "LOGIN" | "PASSWORD_RESET";

// export const getJwtSecret = (): string => {
//   const secret = process.env.JWT_SECRET;

//   if (!secret) {
//     throw new Error("JWT_SECRET is missing");
//   }

//   return secret;
// };

const isProduction = process.env.NODE_ENV === "production";

const refreshCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ("none" as const) : ("lax" as const),
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const getAccessTokenSecret = ():string=>{
  const secret = process.env.JWT_ACCESS_SECRET;
  if(!secret) throw new Error("JWT_ACCESS_SECRET is missing")
    return secret
}
export const getRefreshTokenSecret = (): string => {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error("JWT_REFRESH_SECRET is missing");
  return secret;
};

export const sanitizeUser = (user: User): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role:user.role,
  is_email_verified: user.is_email_verified,
  email_verified_at: user.email_verified_at ?? null,
});

export const generateVerificationToken = (): string =>
  randomBytes(32).toString("hex");

export const getEmailVerificationExpiryDate = (): Date => {
  const expiresInMs = 1000 * 60 * 60 * 24; // 24 hours
  return new Date(Date.now() + expiresInMs);
};

export const buildEmailVerificationUrl = (token: string, email?: string): string => {
  const clientUrl = process.env.CLIENT_URL ?? "http://localhost:8333";
  const verificationUrl = new URL("/verify-email", clientUrl);

  verificationUrl.searchParams.set("token", token);

  if (email) {
    verificationUrl.searchParams.set("email", email);
  }

  return verificationUrl.toString();
};
const accessTokenExpiresIn =
  (process.env.ACCESS_TOKEN_EXPIRES_IN ?? "15m") as SignOptions["expiresIn"];

const refreshTokenExpiresIn =
  (process.env.REFRESH_TOKEN_EXPIRES_IN ?? "7d") as SignOptions["expiresIn"];

export const issueAccessToken = (user: PublicUser): string =>
  jwt.sign(
    { id: user.id, email: user.email,role:user.role },
    getAccessTokenSecret(),
    { expiresIn: accessTokenExpiresIn },
  );

export const issueRefreshToken = (
  user: PublicUser,
  sessionId: string,
): string =>
  jwt.sign(
    { id: user.id, email: user.email,role:user.role, sessionId },
    getRefreshTokenSecret(),
    { expiresIn: refreshTokenExpiresIn },
  );

export const verifyAccessToken = (token:string):AuthTokenPayload=>
  jwt.verify(token,getAccessTokenSecret()) as AuthTokenPayload;

export const verifyRefreshToken = (token:string):RefreshTokenPayload=>
  jwt.verify(token,getRefreshTokenSecret()) as RefreshTokenPayload;

export const hashToken =(token:string):string=>
  createHash("sha256").update(token).digest("hex");

const getOtpSecret = (): string => {
  const secret = process.env.OTP_SECRET ?? process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error("OTP_SECRET or JWT_ACCESS_SECRET is missing");
  return secret;
};

export const generateOtpCode = (): string =>
  randomInt(0, 1000000).toString().padStart(6, "0");

export const hashOtp = (
  email: string,
  purpose: OtpPurpose,
  otp: string,
): string =>
  createHash("sha256")
    .update(`${email.trim().toLowerCase()}:${purpose}:${otp}:${getOtpSecret()}`)
    .digest("hex");

export const getOtpExpiryDate = (): Date => {
  const expiresInMs = 1000 * 60 * 10; // 10 minutes
  return new Date(Date.now() + expiresInMs);
};

export const validateOtpFormat = (otp: unknown): string => {
  if (typeof otp !== "string" || !otp.trim()) {
    return "OTP is required";
  }

  if (!/^\d{6}$/.test(otp.trim())) {
    return "Enter the 6-digit OTP";
  }

  return "";
};

export const setRefreshTokenCookie = (res:Response,token:string):void=>{
  res.cookie("refreshToken",token,refreshCookieOptions);
}
export const clearRefreshTokenCookie = (res:Response):void=>{
  res.clearCookie("refreshToken", refreshCookieOptions)
}


// export const setAuthCookie = (res: Response, token: string): void => {
//   res.cookie("token", token, authCookieOptions);
// };

// export const clearAuthCookie = (res: Response): void => {
//   res.clearCookie("token", authCookieOptions);
// };

export const validateName = (name: unknown): string => {
  if (typeof name !== "string" || !name.trim()) {
    return "Name is required";
  }

  if (name.trim().length < 2) {
    return "Name must be at least 2 characters";
  }

  if (name.trim().length > 50) {
    return "Name must be 50 characters or less";
  }

  return "";
};

export const validateEmail = (email: unknown): string => {
  if (typeof email !== "string" || !email.trim()) {
    return "Email is required";
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email.trim())) {
    return "Enter a valid email address";
  }

  return "";
};

export const validatePassword = (password: unknown): string => {
  if (typeof password !== "string" || !password) {
    return "Password is required";
  }

  if (password.length < 8) {
    return "Password must be at least 8 characters";
  }

  if (!/[a-z]/.test(password)) {
    return "Password needs a lowercase letter";
  }

  if (!/[A-Z]/.test(password)) {
    return "Password needs an uppercase letter";
  }

  if (!/[0-9]/.test(password)) {
    return "Password needs a number";
  }

  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password needs a special character";
  }

  return "";
};

export const getRefreshExpiryDate = ():Date=>{
  const expiresInMs =7*24*60*60*1000;
  return new Date(Date.now()+expiresInMs);

}

export const generatepasswordResetToken = ():string=>
  randomBytes(32).toString("hex");  

export const getPasswordResetExpiryDate = ():Date=>{
  const expiresInMs = 1000*60*60; // 1 hour
  return new Date(Date.now()+expiresInMs);
}

export const buildPasswordResetUrl = (token:string):string=>{

  const clientUrl = process.env.CLIENT_URL ?? "http://localhost:8333";
  const resetUrl = new URL("/reset-password",clientUrl);
  resetUrl.searchParams.set("token",token);
  return resetUrl.toString();
}
