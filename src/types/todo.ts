export type TodoPriority = "low" | "medium" | "high";

export interface Todo {
  id: number;
  title: string;
  completed: boolean;
  user_id: number;
  due_date: Date | null;
  priority: TodoPriority;
  tags: string[];
  created_at: Date;
  deleted_at: Date | null;
}

export type TodoSummary = {
  total: number;
  active: number;
  completed: number;
  overdue: number;
  completionRate: number;
};

export type TodoPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type TodoListResponse = {
  items: Todo[];
  pagination: TodoPagination;
  summary: TodoSummary;
};

export type TodoSortOption =
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "completed_first"
  | "pending_first"
  | "due_date"
  | "priority";
