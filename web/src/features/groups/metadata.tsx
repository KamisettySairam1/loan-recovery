import type { DataColumn } from "../../components/ui/DataTable";
import { formatMoney } from "../../shared/formatters";
import type { FinancialGroup } from "./types";

export const groupPage = {
  eyebrow: "SHARED FINANCES",
  title: "Groups",
  description: "Organize shared contributions and expenses with people you trust.",
  createLabel: "Create group",
  emptyTitle: "No groups yet",
  emptyDescription: "Create a group to keep shared financial activity organized.",
  formTitle: "Create a group",
  formDescription: "Start a shared space for household, travel or other contributions.",
  successMessage: "Group created.",
};

export const groupColumns: DataColumn<FinancialGroup>[] = [
  {
    key: "name",
    label: "Group",
    tooltip: "The name of this shared financial space.",
    render: (group) => <strong>{group.name}</strong>,
  },
  {
    key: "purpose",
    label: "Purpose",
    render: (group) => group.purpose || "—",
    priority: "secondary",
  },
  {
    key: "members",
    label: "Members",
    tooltip: "People who currently belong to the group.",
    render: (group) => group.member_count.toString(),
  },
  {
    key: "contributed",
    label: "Contributed",
    render: (group) => formatMoney(group.total_contributed),
    align: "right",
  },
  {
    key: "due",
    label: "Next settlement",
    render: (group) => group.settlement_due ?? "Not set",
    priority: "secondary",
  },
];
