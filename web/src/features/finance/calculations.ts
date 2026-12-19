import type { FinanceTransaction, FinancialSnapshot } from "./types";

export function calculateSnapshot(
  transactions: FinanceTransaction[],
  accountBalancePaise: number,
): FinancialSnapshot {
  return transactions.reduce(
    (snapshot, transaction) => {
      switch (transaction.kind) {
        case "income":
          snapshot.incomePaise += transaction.amountPaise;
          break;
        case "expense":
          snapshot.expensePaise += transaction.amountPaise;
          break;
        case "lent":
          snapshot.lentPaise += transaction.amountPaise;
          break;
        case "borrowed":
          snapshot.borrowedPaise += transaction.amountPaise;
          break;
        case "savings":
          snapshot.savingsPaise += transaction.amountPaise;
          break;
      }
      return snapshot;
    },
    {
      incomePaise: 0,
      expensePaise: 0,
      balancePaise: accountBalancePaise,
      lentPaise: 0,
      borrowedPaise: 0,
      savingsPaise: 0,
    },
  );
}
