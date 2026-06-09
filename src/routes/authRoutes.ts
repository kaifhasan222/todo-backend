import { Router } from "express";
import { forgotPassword, login, logout, me, refreshAccessToken, register, resendVerificationEmail, resetPassword, verifyEmail, verifyOtp } from "../controllers/authController";
import { authMiddleware } from "../middlewares/authMiddleware";
import rateLimit from "express-rate-limit";
 
const router = Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many auth attempts. Please try again later.",
    code: "AUTH_RATE_LIMIT_EXCEEDED",
  },
});
router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/verify-otp", authLimiter, verifyOtp);
router.get("/me", authMiddleware,me);
router.post("/logout", logout);
router.post("/refresh",refreshAccessToken)
router.get("/verify-email", verifyEmail);
router.post("/resend-verification-email", authLimiter, resendVerificationEmail);
router.post("/forgot-password", authLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);

export default router;
