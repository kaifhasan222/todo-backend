import bcrypt from "bcryptjs";
import { Request, Response } from "express";
import { randomUUID } from "crypto";

import { PublicUser, User } from "../types/user";
import { AuthRequest } from "../types/auth";
import { prisma } from "../config/prisma";
import {
  clearRefreshTokenCookie,
  generateVerificationToken,
  getEmailVerificationExpiryDate,
  getRefreshExpiryDate,
  hashToken,
  issueAccessToken,
  issueRefreshToken,
  sanitizeUser,
  setRefreshTokenCookie,
  validateEmail,
  validateName,
  validatePassword,
  verifyRefreshToken,
} from "../utils/auth";
import { Role } from "../generated/prisma/enums";
import { isEmailVerificationEnabled, sendVerificationEmail } from "../utils/mailer";

const MAIL_DELIVERY_WARNING =
  "Account created, but we could not send the verification email. Please use resend verification.";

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

const createEmailVerificationToken = async (userId: number): Promise<string> => {
  try {
    await prisma.email_verification_tokens.deleteMany({
      where: { user_id: userId },
    });

    const rawToken = generateVerificationToken();

    await prisma.email_verification_tokens.create({
      data: {
        user_id: userId,
        token_hash: hashToken(rawToken),
        expires_at: getEmailVerificationExpiryDate(),
      },
    });

    return rawToken;
  } catch (error) {
    logPrismaError("Failed to create verification token", error);
    throw error;
  }
};

const deliverVerificationEmail = async (
  email: string,
  token: string,
): Promise<boolean> => {
  try {
    await sendVerificationEmail(email, token);
    return true;
  } catch (error) {
    console.error("[auth] Verification email delivery failed", {
      email,
      error,
    });
    return false;
  }
};

const createSessionAndTokens = async (user:PublicUser)=>{
  const sessionId = randomUUID();
  const accessToken = issueAccessToken(user);
  const refreshToken = issueRefreshToken(user,sessionId);
  await prisma.refresh_sessions.create({
    data:{
      id:sessionId,
      user_id:user.id,
      token_hash:hashToken(refreshToken),
      expires_at:getRefreshExpiryDate(),
    },
  });
  return {accessToken,refreshToken}

}
export const register= async(req:Request,res:Response)=>{
    const {name,email,password} = req.body;

    const nameError = validateName(name);
    const emailError = validateEmail(email);
    const passwordError = validatePassword(password);

    if (nameError || emailError || passwordError) {
        return res.status(400).json({
            message: nameError || emailError || passwordError
        });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = name.trim();
    const existingUser =  await findUserByEmail(normalizedEmail);
    const emailVerificationEnabled = isEmailVerificationEnabled();

    if(existingUser){

      if(!existingUser.is_email_verified){
        if (!emailVerificationEnabled) {
          const verifiedUser = await prisma.users.update({
            where: { id: existingUser.id },
            data: {
              is_email_verified: true,
              email_verified_at: new Date(),
            },
          });

          const publicUser = sanitizeUser(verifiedUser);
          const {accessToken, refreshToken} = await createSessionAndTokens(publicUser);
          setRefreshTokenCookie(res, refreshToken);

          return res.status(200).json({
            message: "Account already exists. Email verification is disabled, so you have been signed in.",
            user: publicUser,
            accessToken,
          });
        }

        const verificationToken = await createEmailVerificationToken(existingUser.id);
        const emailSent = await deliverVerificationEmail(existingUser.email, verificationToken);

        if (!emailSent) {
          return res.status(200).json({
            message: MAIL_DELIVERY_WARNING,
            code: "VERIFICATION_EMAIL_SEND_FAILED",
          });
        }

        return res.status(200).json({
          message:"Account already exists but email not verified. A new verification email has been sent."
        });
      }
        return res.status(400).json({
            message:"User already exists"
        });
    }

    const hashPassword = await bcrypt.hash(password,10);

  //   const user:User = {
  //       id:Date.now(),
  //       name:normalizedName,
  //       email:normalizedEmail,
  //       password:hashPassword
  // }
  // users.push(user);
  // const insertResult = await pool.query<User>(`INSERT INTO users (name, email,password) VALUES ($1, $2, $3) RETURNING id, name, email, password`,[normalizedName, normalizedEmail, hashPassword],);
  // const user = insertResult.rows[0];
  let user;
  try {
    user = await prisma.users.create({
      data:{
          name:normalizedName,
          email:normalizedEmail,
          password:hashPassword,
          role:Role.USER,
          is_email_verified:!emailVerificationEnabled,
          email_verified_at: emailVerificationEnabled ? null : new Date(),
      }
    });
  } catch (error) {
    logPrismaError("Failed to create user during registration", error);
    throw error;
  }

  if (!emailVerificationEnabled) {
    const publicUser = sanitizeUser(user);
    const {accessToken, refreshToken} = await createSessionAndTokens(publicUser);
    setRefreshTokenCookie(res, refreshToken);

    return res.status(201).json({
      message:"User registered successfully",
      user: publicUser,
      accessToken,
    });
  }

  const verificationToken = await createEmailVerificationToken(user.id);
  const emailSent = await deliverVerificationEmail(user.email, verificationToken);

  if (!emailSent) {
    return res.status(201).json({
      message: MAIL_DELIVERY_WARNING,
      code: "VERIFICATION_EMAIL_SEND_FAILED",
    });
  }

  return res.status(201).json({
    message:"User registered successfully. Please check your email to verify your account."
  });

    // const publicUser = sanitizeUser(user);
    // const {accessToken, refreshToken} =await createSessionAndTokens(publicUser)
    // // const token = issueToken(publicUser);
    // // setAuthCookie(res, token);

    // setRefreshTokenCookie(res,refreshToken)

    // res.status(201).json({
    //     message:"user Registered",
    //     user: publicUser,
    //     accessToken
    // })
};

export const login = async (req:Request,res:Response)=>{
    const {email, password} = req.body;

    const emailError = validateEmail(email);
    const passwordError = validatePassword(password);

    if (emailError || passwordError) {
        return res.status(400).json({
            message: emailError || passwordError
        });
    }

    const validUser = await findUserByEmail(email.trim().toLowerCase());

    if(!validUser){
        return res.status(404).json({
            message:"user Not Found !"
        })
    }

    const isPasswordMatch = await bcrypt.compare(password,validUser.password);

    if(!isPasswordMatch){
        return res.status(401).json({message:"Invalid Password"});
        
    }

    if(isEmailVerificationEnabled() && !validUser.is_email_verified){
      return res.status(403).json({
        message:"Please verify your email before logging in.",
        code:"EMAIL_NOT_VERIFIED",
      });
    }

  const publicUser = sanitizeUser(validUser);
  const {accessToken,refreshToken}  = await createSessionAndTokens(publicUser)

    // const token = issueToken(sanitizeUser(validUser));

    // setAuthCookie(res, token);
    setRefreshTokenCookie(res,refreshToken)

    res.json({
        message:"login successful",
        user: publicUser,
        accessToken
    })
};

export const refreshAccessToken = async (req:Request,res:Response)=>{
  const refreshToken  = req.cookies.refreshToken as string|undefined;
  if(!refreshToken){
    return res.status(401).json({
      message:"Unauthorized -No refresh token"
    })
  }

  try{
    const decoded = verifyRefreshToken(refreshToken);
    const session = await prisma.refresh_sessions.findUnique({
      where:{id:decoded.sessionId},
    })
    if(!session){
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message:"Unauthorized - Session not found",
      })
    }
    if(session.token_hash !== hashToken(refreshToken)){
      await prisma.refresh_sessions.delete({
        where:{id:session.id},
      });
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message:"Unauthorized -Refresh token mismatch"
      })
    }
    if(session.expires_at < new Date()){
      await prisma.refresh_sessions.delete({
        where: {id:session.id},
      })
      clearRefreshTokenCookie(res);
      return res.status(401).json({
        message:"Unauthorized - Refresh token expired"
      })
    }
    const user = await prisma.users.findUnique({
      where:{id:decoded.id}
    })
    if(!user){
      await prisma.refresh_sessions.delete({
        where:{id:session.id}
      })
       clearRefreshTokenCookie(res);
      return res.status(401).json({
        message: "Unauthorized - User not found",
      });
    }

    const publicUser = sanitizeUser(user);
    const newAccessToken = issueAccessToken(publicUser);
    const newRefreshToken = issueRefreshToken(publicUser,session.id);

    await prisma.refresh_sessions.update({
      where:{id:session.id},
      data:{
        token_hash:hashToken(newRefreshToken),
        expires_at: getRefreshExpiryDate(),
      }
    })
    setRefreshTokenCookie(res,newRefreshToken)

    return res.json({
      accessToken:newAccessToken
    })

  }catch{
    clearRefreshTokenCookie(res);
    return res.status(401).json({
      message: "Unauthroized-  Invalid refresh token"
    })
  }
}
export const me = async (req: AuthRequest, res: Response) => {
    // const token = req.cookies.token as string | undefined;
    if(!req.user){
      return res.status(401).json({
        message:"Unauthorized"
      })

    }
    const user = await prisma.users.findUnique({
      where:{id:req.user.id},

    })
    if(!user){
      return res.status(404).json({
        message:"User not found"
      })
    }

    return res.json({
      user: sanitizeUser(user)
    })
    // if (!token) {
    //     res.status(401).json({
    //         message: "Unauthorized - No Token",
    //     });
    //     return;
    // }

    // try {
    //     const secret = getJwtSecret();
    //     const decoded = jwt.verify(token, secret) as {
    //         id: number;
    //         email: string;
    //     };

        // const validUser = users.find((user) => user.id === decoded.id && user.email === decoded.email);

      // const result = await pool.query<User>("SELECT id, name, email, password FROM users WHERE id  = $1 AND email = $2", [decoded.id, decoded.email],);
      // const validUser = result.rows[0];
    //   const validUser = await prisma.users.findFirst({
    //     where: {
    //         id: decoded.id,
    //         email: decoded.email
    //     }
    //   });

    //     if (!validUser) {
    //         res.status(401).json({
    //             message: "Unauthorized - Invalid Session",
    //         });
    //         return;
    //     }

    //     res.json({
    //         user: sanitizeUser(validUser),
    //     });
    // } catch {
    //     if (!process.env.JWT_SECRET) {
    //         res.status(500).json({
    //             message: "Server misconfigured - JWT secret missing",
    //         });
    //         return;
    //     }

    //     res.status(401).json({
    //         message: "Unauthorized - Invalid Token",
    //     });
    // }
};

export const logout = async (req: Request, res: Response) => {
    // clearAuthCookie(res);
    // res.json({
    //     message: "logout successful",
    // });
    const refreshToken  = req.cookies.refreshToken as string |undefined

    if(refreshToken){
      try{
        const decoded = verifyRefreshToken(refreshToken);
        await prisma.refresh_sessions.deleteMany({
          where:{
            id:decoded.sessionId,
            user_id:decoded.id
          }
        })
      }catch{
        // Even if the token is invalid, clearing the cookie is enough for logout.
      }

    }
    clearRefreshTokenCookie(res);
    return res.json({
      message:"Logout successful"
    })
};


export const verifyEmail = async (req: Request, res: Response) => {
  const token = req.query.token;

  if (typeof token !== "string" || !token.trim()) {
    return res.status(400).json({
      message: "Verification token is required",
    });
  }

  const hashedToken = hashToken(token);

  const verificationToken = await prisma.email_verification_tokens.findUnique({
    where: {
      token_hash: hashedToken,
    },
  });

  if (!verificationToken) {
    return res.status(400).json({
      message: "Invalid verification token",
      code: "INVALID_VERIFICATION_TOKEN",
    });
  }

  if (verificationToken.expires_at < new Date()) {
    await prisma.email_verification_tokens.delete({
      where: { id: verificationToken.id },
    });

    return res.status(400).json({
      message: "Verification token expired",
      code: "VERIFICATION_TOKEN_EXPIRED",
    });
  }

  const verifiedUser = await prisma.users.update({
    where: { id: verificationToken.user_id },
    data: {
      is_email_verified: true,
      email_verified_at: new Date(),
    },
  });

  await prisma.email_verification_tokens.delete({
    where: { id: verificationToken.id },
  });

  const publicUser = sanitizeUser(verifiedUser);
  const { accessToken, refreshToken } = await createSessionAndTokens(publicUser);

  setRefreshTokenCookie(res, refreshToken);

  return res.json({
    message: "Email verified successfully. You are now signed in.",
    user: publicUser,
    accessToken,
  });
};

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

  const verificationToken = await createEmailVerificationToken(user.id);
  const emailSent = await deliverVerificationEmail(user.email, verificationToken);

  if (!emailSent) {
    return res.status(200).json({
      message: MAIL_DELIVERY_WARNING,
      code: "VERIFICATION_EMAIL_SEND_FAILED",
    });
  }

  return res.json({
    message: "Verification email sent",
  });
};
