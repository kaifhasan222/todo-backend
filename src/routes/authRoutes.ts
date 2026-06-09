import { Router } from "express";
import { forgotPassword, login, logout, me, refreshAccessToken, register, resendVerificationEmail, resetPassword, verifyEmail, verifyOtp } from "../controllers/authController";
import { authMiddleware } from "../middlewares/authMiddleware";
 
const router = Router();

router.post("/register",register);
router.post("/login",login);
router.post("/verify-otp", verifyOtp);
router.get("/me", authMiddleware,me);
router.post("/logout", logout);
router.post("/refresh",refreshAccessToken)
router.get("/verify-email", verifyEmail);
router.post("/resend-verification-email", resendVerificationEmail);
router.post("/forgot-password",forgotPassword);
router.post("/reset-password", resetPassword);

export default router;
