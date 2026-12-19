export type LoanStatus = "overdue" | "in-progress" | "promise-to-pay";

export type LoanAccount = {
  borrower: string;
  reference: string;
  dueDate: string;
  amountDue: number;
  status: LoanStatus;
};
