import type { LoanAccount, LoanStatus } from "../../loan-accounts/types";
import { formatCurrency, formatDueDate } from "../../../shared/formatters";
import { Panel } from "../../../components/ui/Panel";

type RecentAccountsTableProps = {
  accounts: LoanAccount[];
};

const statusLabels: Record<LoanStatus, string> = {
  overdue: "Overdue",
  "in-progress": "In progress",
  "promise-to-pay": "Promise to pay",
};

export function RecentAccountsTable({ accounts }: RecentAccountsTableProps) {
  return (
    <Panel
      id="accounts"
      className="accounts-panel"
      headingClassName="accounts-heading"
      title="Recent loan accounts"
      description="A quick look at the latest account activity"
      action={<a className="text-link" href="#accounts">All accounts <span>→</span></a>}
    >
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Borrower</th>
              <th scope="col">Reference</th>
              <th scope="col">Due date</th>
              <th scope="col">Amount due</th>
              <th scope="col">Status</th>
              <th scope="col" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {accounts.map((account, index) => (
              <tr key={account.reference}>
                <td>
                  <div className="borrower-cell">
                    <span className={`borrower-avatar avatar-${(index % 4) + 1}`} aria-hidden="true">
                      {account.borrower.split(" ").map((part) => part[0]).join("")}
                    </span>
                    <strong>{account.borrower}</strong>
                  </div>
                </td>
                <td className="reference-cell">{account.reference}</td>
                <td>{formatDueDate(account.dueDate)}</td>
                <td className="amount-cell">{formatCurrency(account.amountDue)}</td>
                <td>
                  <span className={`status-pill status-${account.status}`}>
                    <span aria-hidden="true" />{statusLabels[account.status]}
                  </span>
                </td>
                <td>
                  <button className="row-menu" type="button" aria-label={`More actions for ${account.borrower}`}>
                    ···
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
