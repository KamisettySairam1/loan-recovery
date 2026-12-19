export type GroupMember = {
  id: string;
  display_name: string;
  role: "owner" | "member";
  joined_at: string;
};

export type FinancialGroup = {
  id: string;
  name: string;
  purpose: string;
  settlement_due: string | null;
  members: GroupMember[];
  member_count: number;
  total_contributed: string;
  created_at: string;
};

export type GroupInput = {
  name: string;
  purpose: string;
  settlement_due: string | null;
};
