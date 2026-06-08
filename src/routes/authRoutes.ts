import { Router } from "express";
import { login, logout, me, refreshAccessToken, register, resendVerificationEmail, verifyEmail } from "../controllers/authController";
import { authMiddleware } from "../middlewares/authMiddleware";
 
const router = Router();

router.post("/register",register);
router.post("/login",login);
router.get("/me", authMiddleware,me);
router.post("/logout", logout);
router.post("/refresh",refreshAccessToken)
router.get("/verify-email", verifyEmail);
router.post("/resend-verification-email", resendVerificationEmail);

export default router;
