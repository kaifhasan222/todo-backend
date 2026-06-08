import bcrypt from "bcryptjs";
import { Request, Response } from "express";
import { randomUUID } from "crypto";

import { PublicUser, User } from "../types/user";
import { AuthRequest } from "../types/auth";
import { prisma } from "../config/prisma";
import {
  clearRefreshTokenCookie,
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

const findUserByEmail = async (email: string): Promise<User | undefined> => {
  // const result = await pool.query<User>("SELECT id, name,email, password FROM users WHERE email  = $1",[email.toLowerCase()],);
  // return result.rows[0];
  const result = await prisma.users.findUnique({
    where: {
      email: email.toLowerCase(),
    },
  })
  return result || undefined;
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

    if(existingUser){
        return res.status(400).json({
            message:"User already exists"
        })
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
  const user = await prisma.users.create({
    data:{
        name:normalizedName,
        email:normalizedEmail,
        password:hashPassword,
        role:"USER"
    }
  }); 


    const publicUser = sanitizeUser(user);
    const {accessToken, refreshToken} =await createSessionAndTokens(publicUser)
    // const token = issueToken(publicUser);
    // setAuthCookie(res, token);

    setRefreshTokenCookie(res,refreshToken)

    res.status(201).json({
        message:"user Registered",
        user: publicUser,
        accessToken
    })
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
