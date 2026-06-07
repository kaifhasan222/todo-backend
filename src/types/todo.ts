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
}
