import { Router } from "express";
import { createTodo, deleteTodo, getTodoById, getTodos, permanentlyDeleteTodo, restoreTodo, updateTodo } from "../controllers/todoController";
import { authMiddleware } from "../middlewares/authMiddleware";

const router = Router();

router.get("/",authMiddleware, getTodos);
router.get("/:id",authMiddleware, getTodoById);
router.post("/",authMiddleware, createTodo);
router.put("/:id",authMiddleware, updateTodo);
router.delete("/:id",authMiddleware, deleteTodo);
router.patch("/:id/restore", authMiddleware,restoreTodo);
router.delete("/:id/permanent",authMiddleware,permanentlyDeleteTodo);

export default router;
