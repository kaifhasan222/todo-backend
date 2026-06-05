import { Request, Response } from "express";
import { todos } from "../data/todoData";
import { Todo } from "../types/todo";

const isValidId = (id: number): boolean => Number.isInteger(id) && id > 0;

const isValidTitle = (title: unknown): title is string =>
  typeof title === "string" && title.trim().length > 0;

const findTodoById = (id: number): Todo | undefined =>
  todos.find((item: Todo) => item.id === id);

export const getTodos = (req: Request, res: Response): void => {
  res.json(todos);
};

export const getTodoById = (req: Request, res: Response): void => {
  const id = Number(req.params.id);

  if (!isValidId(id)) {
    res.status(400).json({ message: "Invalid todo id" });
    return;
  }

  const todo = findTodoById(id);

  if (!todo) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  res.json(todo);
};

export const createTodo = (req: Request, res: Response): void => {
  const { title } = req.body;

  if (!isValidTitle(title)) {
    res.status(400).json({ message: "Title is required" });
    return;
  }

  const newTodo: Todo = {
    id: Date.now(),
    title: title.trim(),
    completed: false,
  };

  todos.push(newTodo);
  res.status(201).json(newTodo);
};

export const updateTodo = (req: Request, res: Response): void => {
  const id = Number(req.params.id);
  const { title, completed } = req.body;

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

  const todo = findTodoById(id);

  if (!todo) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  todo.title = title !== undefined ? title.trim() : todo.title;
  todo.completed = completed ?? todo.completed;

  res.json(todo);
};

export const deleteTodo = (req: Request, res: Response): void => {
  const id = Number(req.params.id);

  if (!isValidId(id)) {
    res.status(400).json({ message: "Invalid todo id" });
    return;
  }

  const index = todos.findIndex((item: Todo) => item.id === id);

  if (index === -1) {
    res.status(404).json({ message: "Todo not found" });
    return;
  }

  todos.splice(index, 1);
  res.json({ message: "Todo deleted successfully" });
};
