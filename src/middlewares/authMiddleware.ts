import { Request,Response,NextFunction } from "express";

import jwt from "jsonwebtoken"

export interface AuthRequest extends Request {
    user?:{
        id:number,
        email:string
    };
}

export const authMiddleware = (req:AuthRequest , res:Response ,next:NextFunction)=>{
    try{
        const token  = req.cookies.token;

        if(!token){
            return res.status(401).json({
                message:"Unauthorized - No Token",
            })
        }

        const secret = process.env.JWT_SECRET;

        if (!secret) {
            return res.status(500).json({
                message: "Server misconfigured - JWT secret missing"
            });
        }

        const decoded  = jwt.verify(token, secret) as {
            id:number;
            email:string;
        }

        req.user = decoded;
        next();
    }catch(error){
        return res.status(401).json({
            message: "Unauthorized - Invaild Token"
        })
    }



}
