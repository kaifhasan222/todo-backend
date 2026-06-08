import { Response, NextFunction } from "express";

import { AuthRequest } from "../types/auth";
import { verifyAccessToken } from "../utils/auth";

export const authMiddleware = (req:AuthRequest , res:Response ,next:NextFunction)=>{
    try{
        // const token  = req.cookies.token;
        const authHeader = req.headers.authorization;

        if(!authHeader || !authHeader.startsWith("Bearer ")){
            return res.status(401).json({
                message:"Unauthorized - Access token missing"
            })
        }
         const token  = authHeader.split(" ")[1];
         const decodeds = verifyAccessToken(token);

         req.user = decodeds
         next();

        // if(!token){
        //     return res.status(401).json({
        //         message:"Unauthorized - No Token",
        //     })
        // }

        // const secret = process.env.JWT_SECRET;

        // if (!secret) {
        //     return res.status(500).json({
        //         message: "Server misconfigured - JWT secret missing"
        //     });
        // }

        // const decoded  = jwt.verify(token, secret) as {
        //     id:number;
        //     email:string;
        // }

        // req.user = decoded;
        // next();

        
    }catch(error){
        return res.status(401).json({
            message: "Unauthorized - Invaild Token"
        })
    }



}
