import type { LifecycleRecord } from "../../shared/lifecycle";

export type ReminderStatus = "open" | "completed";
export type ReminderRecipientType = "self" | "other";

export type ReminderRecord = LifecycleRecord & {
  id: number;
  title: string;
  notes: string;
  due_at: string;
  recipient_type?: ReminderRecipientType;
  recipient_name?: string;
  recipient_email?: string;
  recipient_phone?: string;
  status: ReminderStatus;
  created_at: string;
};

export type ReminderInput = {
  title: string;
  notes: string;
  due_at: string;
  recipient_type: ReminderRecipientType;
  recipient_name?: string;
  recipient_email?: string;
  recipient_phone?: string;
};
