import type { LifecycleRecord } from "../../shared/lifecycle";

export type ReminderStatus = "open" | "completed";

export type ReminderRecord = LifecycleRecord & {
  id: number;
  title: string;
  notes: string;
  due_at: string;
  status: ReminderStatus;
  created_at: string;
};

export type ReminderInput = {
  title: string;
  notes: string;
  due_at: string;
};
