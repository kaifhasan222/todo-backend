import { Request, Response } from "express";
import { AuthRequest } from "../types/auth";
import { Todo, TodoListResponse, TodoPriority } from "../types/todo";
import { prisma } from "../config/prisma";
import {
  DEFAULT_TODO_LIMIT,
  MAX_TODO_LIMIT,
  getTodoOrderBy,
  getTodoSummary,
  getTodoWhereClause,
  isValidId,
  isValidPriority,
  isValidTitle,
  parseDueDate,
  parsePositiveInteger,
  parseTags,
  todoSelect,
} from "../utils/todo";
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
    tags: result.tags,
  };
};
export const getTodos = async (
  req: AuthRequest,
  res: Response<TodoListResponse | { message: string }>,
): Promise<void> => {
  const userId = req.user?.id;
  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  const where = getTodoWhereClause(userId, req.query);
  const page = parsePositiveInteger(req.query.page, 1);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_TODO_LIMIT, MAX_TODO_LIMIT);
  const skip = (page - 1) * limit;

  const [total, summaryTodos, items] = await Promise.all([
    prisma.todos.count({ where }),
    prisma.todos.findMany({
      where,
      select: {
        completed: true,
        due_date: true,
      },
    }),
    prisma.todos.findMany({
      where,
      orderBy: getTodoOrderBy(req.query.sort),
      skip,
      take: limit,
      select: todoSelect,
    }),
  ]);
  const normalizedItems: Todo[] = items.map((item) => ({
    ...item,
    priority: item.priority as TodoPriority,
    tags: item.tags,
  }));

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  res.json({
    items: normalizedItems,
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
    summary: getTodoSummary(summaryTodos),
  });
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
  const { title, due_date, priority, tags } = req.body;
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
  const normalizedPriority =
    priority === undefined ? undefined : String(priority).trim().toLowerCase();
  if(priority !== undefined && !isValidPriority(normalizedPriority)){
    res.status(400).json({ message: "Invalid priority value" });
    return;
  }
  const parsedTags = parseTags(tags);
  if (tags !== undefined && parsedTags === undefined) {
    res.status(400).json({ message: "Tags must be an array of strings" });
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
      priority: normalizedPriority === undefined ? "medium" : (normalizedPriority as TodoPriority),
      tags: parsedTags ?? [],
    },
    select: todoSelect
  });
  res.status(201).json(newTodo);
};

export const updateTodo = async (req: AuthRequest, res: Response): Promise<void> => {
  const id = Number(req.params.id);
  const { title, completed, due_date, priority, tags } = req.body;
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
  const parsedTags = parseTags(tags);
  if (tags !== undefined && parsedTags === undefined) {
    res.status(400).json({ message: "Tags must be an array of strings" });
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
      priority: normalizedPriority === undefined ? todo.priority : normalizedPriority as TodoPriority,
      tags: parsedTags === undefined ? todo.tags : parsedTags,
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

  // const todo = await findTodoById(id, userId);
  const todo  = await prisma.todos.findFirst({
    where: {
      id,
      user_id: userId,
      deleted_at: null,
    },
  });

  if (!todo) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  // todos.splice(index, 1);
  // await pool.query(`DELETE FOROM todos WHERE id  = $1 AND user_id = $2`,[id, userId],);
    await prisma.todos.updateMany({
      where:{
        id,
        user_id: userId, 
        deleted_at: null,
      },
      data:{
        deleted_at: new Date(),
      }
    });

  // await prisma.todos.deleteMany({
  //   where: {
  //     id: id,
  //     user_id: userId
  //   }
  // });
  res.json({ message: "Todo deleted successfully" });
};

export const restoreTodo = async (req: AuthRequest, res: Response): Promise<void> => {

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
  const result = await prisma.todos.updateMany({
    where:{
      id,
      user_id: userId, 
      deleted_at: { not: null },
    },
    data:{
      deleted_at: null,
    }
  });
  if(result.count === 0){
    res.status(404).json({ message: "Todo not found or not in trash" });
    return;
  }
  const restoredTodo = await findTodoById(id, userId);
  res.json(restoredTodo);
}

export const permanentlyDeleteTodo = async(req:AuthRequest, res:Response):Promise<void>=>{

  const id  = Number(req.params.id);
  const userId = req.user?.id;
  
  if(!userId){
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  if (!isValidId(id)) {
    res.status(400).json({ message: "Invalid todo id" });
    return;
  }
  const result = await prisma.todos.deleteMany({
    where:{
      id,
      user_id:userId,
      deleted_at: { not: null },
    }
  })
  if(result.count === 0){
    res.status(404).json({ message: "Todo not found or not in trash" });
    return;
  }
  res.json({ message: "Todo permanently deleted successfully" });
}
