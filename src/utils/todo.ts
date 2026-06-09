import { Request } from "express";

import { Todo, TodoPriority, TodoSortOption, TodoSummary } from "../types/todo";

const VALID_PRIORITIES: TodoPriority[] = ["low", "medium", "high"];

export const DEFAULT_TODO_LIMIT = 8;
export const MAX_TODO_LIMIT = 50;

export const isValidId = (id: number): boolean => Number.isInteger(id) && id > 0;

export const isValidTitle = (title: unknown): title is string =>
  typeof title === "string" && title.trim().length > 0;

export const isValidPriority = (value: unknown): value is TodoPriority =>
  typeof value === "string" && VALID_PRIORITIES.includes(value as TodoPriority);

export const parseTags = (value: unknown): string[] | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    return undefined;
  }

  const tags = value
    .map((tag) => (typeof tag === "string" ? tag.trim() : ""))
    .filter((tag) => tag.length > 0);

  return Array.from(new Set(tags));
};

export const getTodoOrderBy = (sort: unknown) => {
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
    case "due_date":
      return [{ due_date: "asc" as const }, { created_at: "desc" as const }];
    case "priority":
      return [{ priority: "desc" as const }, { created_at: "desc" as const }];
    case "newest":
    default:
      return [{ created_at: "desc" as const }, { id: "desc" as const }];
  }
};

export const getTodoWhereClause = (userId: number, query: Request["query"]) => {
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const status = typeof query.status === "string" ? query.status.trim() : "all";
  const priority =
    typeof query.priority === "string"
      ? query.priority.trim().toLowerCase()
      : "";
  const tag = typeof query.tag === "string" ? query.tag.trim() : "";
  const view = typeof query.view === "string" ? query.view.trim() : "active";

  return {
    user_id: userId,
    deleted_at: view === "trash" ? { not: null } : null,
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
    ...(isValidPriority(priority) ? { priority } : {}),
    ...(tag ? { tags: { has: tag } } : {}),
  };
};

export const parseDueDate = (value: unknown): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;

  return date;
};

export const parsePositiveInteger = (
  value: unknown,
  fallback: number,
  max?: number,
): number => {
  if (typeof value !== "string") {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback;
  }

  if (typeof max === "number") {
    return Math.min(parsed, max);
  }

  return parsed;
};

export const isTodoOverdue = (
  todo: Pick<Todo, "completed" | "due_date">,
): boolean => {
  if (todo.completed || !todo.due_date) {
    return false;
  }

  const endOfDueDay = new Date(todo.due_date);
  endOfDueDay.setHours(23, 59, 59, 999);

  return endOfDueDay.getTime() < Date.now();
};

export const getTodoSummary = (
  todos: Array<Pick<Todo, "completed" | "due_date">>,
): TodoSummary => {
  const completed = todos.filter((todo) => todo.completed).length;
  const overdue = todos.filter((todo) => isTodoOverdue(todo)).length;
  const total = todos.length;

  return {
    total,
    active: total - completed,
    completed,
    overdue,
    completionRate: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
};

export const todoSelect = {
  id: true,
  title: true,
  completed: true,
  user_id: true,
  due_date: true,
  priority: true,
  tags: true,
  created_at: true,
  deleted_at: true,
} as const;
