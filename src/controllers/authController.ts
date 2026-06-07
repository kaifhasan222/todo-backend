import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Request, Response } from "express";

import { PublicUser, User } from "../types/user";
import {prisma} from "../config/prisma"

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is missing");
  }

  return secret;
};

const isProduction = process.env.NODE_ENV === "production";

const authCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" as const : "lax" as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const sanitizeUser = (user: User): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
});

const issueToken = (user: PublicUser): string =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
    },
    getJwtSecret(),
    {
      expiresIn: "7d",
    },
  );

const setAuthCookie = (res: Response, token: string): void => {
  res.cookie("token", token, authCookieOptions);
};

const clearAuthCookie = (res: Response): void => {
  res.clearCookie("token", authCookieOptions);
};

const validateName = (name: unknown): string => {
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

const validateEmail = (email: unknown): string => {
  if (typeof email !== "string" || !email.trim()) {
    return "Email is required";
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email.trim())) {
    return "Enter a valid email address";
  }

  return "";
};

const validatePassword = (password: unknown): string => {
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
        password:hashPassword
    }
  }); 


    const publicUser = sanitizeUser(user);
    const token = issueToken(publicUser);
    setAuthCookie(res, token);

    res.status(201).json({
        message:"user Registered",
        user: publicUser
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

    const token  = jwt.sign({
        id:validUser.id,
        email:validUser.email

    },
    getJwtSecret(),
    {
        expiresIn:"7d",
    });

    setAuthCookie(res, token);

    res.json({
        message:"login successful",
        user: sanitizeUser(validUser)
    })
};

export const me = async (req: Request, res: Response): Promise<void> => {
    const token = req.cookies.token as string | undefined;

    if (!token) {
        res.status(401).json({
            message: "Unauthorized - No Token",
        });
        return;
    }

    try {
        const secret = getJwtSecret();
        const decoded = jwt.verify(token, secret) as {
            id: number;
            email: string;
        };

        // const validUser = users.find((user) => user.id === decoded.id && user.email === decoded.email);

      // const result = await pool.query<User>("SELECT id, name, email, password FROM users WHERE id  = $1 AND email = $2", [decoded.id, decoded.email],);
      // const validUser = result.rows[0];
      const validUser = await prisma.users.findFirst({
        where: {
            id: decoded.id,
            email: decoded.email
        }
      });

        if (!validUser) {
            res.status(401).json({
                message: "Unauthorized - Invalid Session",
            });
            return;
        }

        res.json({
            user: sanitizeUser(validUser),
        });
    } catch {
        if (!process.env.JWT_SECRET) {
            res.status(500).json({
                message: "Server misconfigured - JWT secret missing",
            });
            return;
        }

        res.status(401).json({
            message: "Unauthorized - Invalid Token",
        });
    }
};

export const logout = (_req: Request, res: Response): void => {
    clearAuthCookie(res);
    res.json({
        message: "logout successful",
    });
};
