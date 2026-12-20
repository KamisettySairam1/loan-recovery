import type { LifecycleRecord } from "../../shared/lifecycle";

export type GroupMember = LifecycleRecord & {
  id: string;
  display_name: string;
  role: "owner" | "member";
  joined_at: string;
};

export type FinancialGroup = LifecycleRecord & {
  id: string;
  name: string;
  purpose: string;
  settlement_due: string | null;
  members: GroupMember[];
  member_count: number;
  total_contributed: string;
  can_manage: boolean;
  created_at: string;
};

export type GroupInput = {
  name: string;
  purpose: string;
  settlement_due: string | null;
};
