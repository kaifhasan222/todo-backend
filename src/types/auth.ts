import { Request } from "express";
import { UserRole } from "./user";

// export interface AuthRequest extends Request {
//   user?: {
//     id: number;
//     email: string;
//   };
// }
export interface AuthTokenPayload {
  id: number;
  email: string;
  role:UserRole;
}

export interface RefreshTokenPayload extends AuthTokenPayload {
  sessionId: string;
}

export interface AuthRequest extends Request {
  user?: AuthTokenPayload;
}
