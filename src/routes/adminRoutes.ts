import { Router } from "express";
import { authMiddleware, authorizeRoles } from "../middlewares/authMiddleware";
import { deleteAnyUser, getAllUsers, updateUserRole } from "../controllers/adminController";

const router  = Router()



router.use(authMiddleware,authorizeRoles("ADMIN"));

router.get("/users",getAllUsers);
router.patch("/users/:id/role",updateUserRole);
router.delete("/users/:id", deleteAnyUser);

export default router;