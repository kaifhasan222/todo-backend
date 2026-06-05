import { Router } from "express";
import { createTodo, deleteTodo, getTodoById, getTodos, updateTodo } from "../controllers/todoController";
import { authMiddleware } from "../middlewares/authMiddleware";

const router = Router();
router.get("/",authMiddleware, getTodos);
router.get("/:id",authMiddleware, getTodoById);
router.post("/",authMiddleware, createTodo);
router.put("/:id",authMiddleware, updateTodo);
router.delete("/:id",authMiddleware, deleteTodo);

export default router;
