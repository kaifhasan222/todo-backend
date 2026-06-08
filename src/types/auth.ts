import { Request } from "express";

// export interface AuthRequest extends Request {
//   user?: {
//     id: number;
//     email: string;
//   };
// }
export interface AuthTokenPayload {
  id: number;
  email: string;
}

export interface RefreshTokenPayload extends AuthTokenPayload {
  sessionId: string;
}

export interface AuthRequest extends Request {
  user?: AuthTokenPayload;
}
