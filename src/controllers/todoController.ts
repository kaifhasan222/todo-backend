import { Request, Response } from "express";
import { todos } from "../data/todoData";
import { Todo, TodoPriority } from "../types/todo";
import { pool } from "../config/db";
import { AuthRequest } from "../middlewares/authMiddleware";
import { prisma } from "../config/prisma";


const VALID_PRIORITIES: TodoPriority[] = ["low", "medium", "high"];

const isValidId = (id: number): boolean => Number.isInteger(id) && id > 0;

const isValidTitle = (title: unknown): title is string =>
  typeof title === "string" && title.trim().length > 0;
const isValidPriority = (value: unknown): value is TodoPriority =>
  typeof value === "string" && VALID_PRIORITIES.includes(value as TodoPriority);

type TodoSortOption =
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "completed_first"
  | "pending_first";

const getTodoOrderBy = (sort: unknown) => {
  const sortValue =
    typeof sort === "string" ? (sort as TodoSortOption) : "newest";

  switch (sortValue) {
    case "oldest":
      return [{ created_at: "asc" as const }, { id: "asc" as const }];
    case "title_asc":
      return [{ title: "asc" as const }, { id: "asc" as const }];
    case "title_desc":
      return [{ title: "desc" as const }, { id: "desc" as const }];
    case "completed_first":
      return [{ completed: "desc" as const }, { created_at: "desc" as const }];
    case "pending_first":
      return [{ completed: "asc" as const }, { created_at: "desc" as const }];
    case "newest":
    default:
      return [{ created_at: "desc" as const }, { id: "desc" as const }];
  }
};

const getTodoWhereClause = (userId: number, query: Request["query"]) => {
  const search =
    typeof query.search === "string" ? query.search.trim() : "";
  const status =
    typeof query.status === "string" ? query.status.trim() : "all";

  return {
    user_id: userId,
    ...(search
      ? {
          title: {
            contains: search,
            mode: "insensitive" as const,
          },
        }
      : {}),
    ...(status === "completed"
      ? { completed: true }
      : status === "active"
        ? { completed: false }
        : {}),
  };
};


const parseDueDate = (
  value: unknown,
): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;

  return date;
};
const todoSelect = {
  id: true,
  title: true,
  completed: true,
  user_id: true,
  due_date: true,
  priority: true,
  created_at: true,
} as const;
const findTodoById = async (
  id: number,
  userId: number,
): Promise<Todo | undefined> => {
  const result = await prisma.todos.findFirst({
    where: {
      id,
      user_id: userId,
    },
    select: todoSelect,
  });

  if (!result) return undefined;

  return {
    ...result,
    priority: result.priority as TodoPriority,
  };
};
export const getTodos = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.id;
  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  // const result  = await pool.query<Todo>("SELECT id, title, completed FROM todos WHERE user_id  = $1 ORDER BY id DESC", [userId],);
  // res.json(result.rows);
  const todos = await prisma.todos.findMany({
    where: getTodoWhereClause(userId, req.query),
    orderBy: getTodoOrderBy(req.query.sort),
    select: todoSelect
  });
  res.json(todos);
};

export const getTodoById = async (req: AuthRequest, res: Response): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.user?.id;
  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  if (!isValidId(id)) {
    res.status(400).json({ message: "Invalid todo id" });
    return;
  }

  const todo = await findTodoById(id, userId);

  if (!todo) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  res.json(todo);
};

export const createTodo = async (req: AuthRequest, res: Response): Promise<void> => {
  const { title, due_date, priority } = req.body;
  const userId = req.user?.id;

  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  if (!isValidTitle(title)) {
    res.status(400).json({ message: "Title is required" });
    return;
  }
  const parsedDueDate = parseDueDate(due_date);
  if(due_date !== undefined && parsedDueDate === undefined){
    res.status(400).json({ message: "Invalid due date" });
    return;
  }
  const normalizedPriority = priority !== undefined ? "medium" : String(priority).trim().toLowerCase();
  if(priority !== undefined && !isValidPriority(normalizedPriority)){
    res.status(400).json({ message: "Invalid priority value" });
    return;
  }
  // const newTodo: Todo = {
  //   id: Date.now(),
  //   title: title.trim(),
  //   completed: false,
  // };

  // todos.push(newTodo);

  // const result = await pool.query<Todo>(`INSERT INTO todos (title, completed, user_id) VALUES ($1, $2, $3) RETURNING id, title, completed, user_id, created_at`, [title.trim(), false, userId],);
  // res.status(201).json(result.rows[0]);

  const newTodo = await prisma.todos.create({
    data:{
      title: title.trim(),
      completed: false,
      user_id: userId,
      due_date: parsedDueDate === undefined ? null : parsedDueDate,
      priority: priority !== undefined ? normalizedPriority as TodoPriority : "medium" 
    },
    select: todoSelect
  });
  res.status(201).json(newTodo);
};

export const updateTodo = async (req: AuthRequest, res: Response): Promise<void> => {
  const id = Number(req.params.id);
  const { title, completed, due_date, priority } = req.body;
  const userId = req.user?.id;
  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  } 
  if (!isValidId(id)) {
    res.status(400).json({ message: "Invalid todo id" });
    return;
  }

  if (title !== undefined && !isValidTitle(title)) {
    res.status(400).json({ message: "Title must not be empty" });
    return;
  }

  if (completed !== undefined && typeof completed !== "boolean") {
    res.status(400).json({ message: "Completed must be a boolean" });
    return;
  }
   const parsedDueDate = parseDueDate(due_date);
  if (due_date !== undefined && parsedDueDate === undefined) {
    res.status(400).json({ message: "Due date is invalid" });
    return;
  }
    const normalizedPriority =
    priority === undefined ? undefined : String(priority).trim().toLowerCase();
  
  if (priority !== undefined && !isValidPriority(normalizedPriority)) {
    res.status(400).json({
      message: "Priority must be low, medium, or high",
    });
    return;
  }

  const todo = await findTodoById(id, userId);

  if (!todo) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  // todo.title = title !== undefined ? title.trim() : todo.title;
  // todo.completed = completed ?? todo.completed;

  const updatedTitle = title !== undefined ? title.trim() : todo.title;
  const updatedCompleted = completed !== undefined ? completed : todo.completed;
  // const result  = await pool.query<Todo>(`UPDATE todos SET title  = $1, completed  = $2 WHERE id  = $3 AND user_id = $4 RETURNING id, title, completed`,[updatedTitle, updatedCompleted, id, userId],);
  // res.json(result.rows[0]);
  const result = await prisma.todos.updateMany({
    where: {
      id: id,
      user_id: userId
    },
    data: {
      title: updatedTitle,
      completed: updatedCompleted,
      due_date: parsedDueDate === undefined ? todo.due_date : parsedDueDate,
      priority: normalizedPriority === undefined ? todo.priority : normalizedPriority as TodoPriority
    }
  });
  if(result.count === 0){
    res.status(404).json({ message: "Todo not found" });
    return;
  }
  const updatedTodo = await findTodoById(id, userId);
  res.json(updatedTodo);
};

export const deleteTodo = async (req: AuthRequest, res: Response): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.user?.id;

  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  if (!isValidId(id)) {
    res.status(400).json({ message: "Invalid todo id" });
    return;
  }

  const todo = await findTodoById(id, userId);

  if (!todo) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  // todos.splice(index, 1);
  // await pool.query(`DELETE FOROM todos WHERE id  = $1 AND user_id = $2`,[id, userId],);

  await prisma.todos.deleteMany({
    where: {
      id: id,
      user_id: userId
    }
  });
  res.json({ message: "Todo deleted successfully" });
};
