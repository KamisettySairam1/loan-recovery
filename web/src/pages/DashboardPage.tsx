import { useEffect, useState, type FormEvent } from "react";
import { calculateSnapshot } from "../features/finance/calculations";
import { demoAccounts, demoTransactions } from "../features/finance/demo-data";
import { financeRepository } from "../features/finance/repository";
import type {
  FinanceCategory,
  FinanceTransaction,
  FinanceTransactionKind,
} from "../features/finance/types";
import { formatPaise } from "../shared/formatters";

const kindLabels: Record<FinanceTransactionKind, string> = {
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
  lent: "Money lent",
  borrowed: "Money borrowed",
  repayment: "Repayment",
  savings: "Savings",
};

const categoryLabels: Record<FinanceCategory, string> = {
  salary: "Salary",
  business: "Business",
  freelance: "Freelance",
  "daily-spending": "Daily spending",
  housing: "Housing",
  transport: "Transport",
  food: "Food",
  health: "Health",
  education: "Education",
  savings: "Savings",
  other: "Other",
};

export function DashboardPage() {
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<FinanceTransactionKind>("expense");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FinanceCategory>("daily-spending");

  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  useEffect(() => {
    let active = true;
    void Promise.all([
      financeRepository.getTransactions(),
      financeRepository.getAccounts(),
    ]).then(async ([storedTransactions, _storedAccounts]) => {
      if (!active) return;
      if (storedTransactions.length === 0) {
        for (const transaction of demoTransactions) {
          await financeRepository.saveTransaction(transaction);
        }
        for (const account of demoAccounts) {
          await financeRepository.saveAccount(account);
        }
        setTransactions(demoTransactions);
      } else {
        setTransactions(storedTransactions);
      }
      setLoaded(true);
    }).catch(() => {
      if (active) setError("Local finance storage is unavailable in this browser.");
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const accountBalancePaise = demoAccounts.reduce(
    (total, account) => total + account.balancePaise,
    0,
  );
  const snapshot = calculateSnapshot(transactions, accountBalancePaise);

  async function addTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (!description.trim()) {
      setError("Enter a short description.");
      return;
    }

    const transaction: FinanceTransaction = {
      id: crypto.randomUUID(),
      kind,
      amountPaise: Math.round(parsedAmount * 100),
      category,
      description: description.trim(),
      transactionDate: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    try {
      await financeRepository.saveTransaction(transaction);
      setTransactions((current) => [transaction, ...current]);
      setAmount("");
      setDescription("");
      setError("");
      setShowForm(false);
    } catch {
      setError("The transaction could not be saved locally.");
    }
  }

  return (
    <>
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{today.toUpperCase()}</p>
          <h1>Good morning, Alex <span className="wave" aria-hidden="true">✦</span></h1>
          <p className="welcome-copy">Your complete financial picture, kept private on this device.</p>
        </div>
        <button className="primary-button" type="button" onClick={() => setShowForm(true)}>
          <span aria-hidden="true">+</span> Add transaction
        </button>
      </section>

      {error && <div className="inline-alert" role="alert">{error}</div>}

      <section className="metrics-grid finance-metrics" aria-label="Financial overview">
        <article className="metric-card"><div className="metric-top"><span>Total income</span><span className="metric-icon mint">↗</span></div><div className="metric-value">{formatPaise(snapshot.incomePaise)}</div><div className="metric-change">Recorded income</div></article>
        <article className="metric-card"><div className="metric-top"><span>Total expenses</span><span className="metric-icon peach">↘</span></div><div className="metric-value">{formatPaise(snapshot.expensePaise)}</div><div className="metric-change">Recorded spending</div></article>
        <article className="metric-card"><div className="metric-top"><span>Recorded balance</span><span className="metric-icon blue">₹</span></div><div className="metric-value">{formatPaise(snapshot.balancePaise)}</div><div className="metric-change">Across cash and bank</div></article>
      </section>

      <section className="finance-summary-grid" aria-label="Money owed and lent">
        <article className="panel finance-summary-card">
          <span className="summary-label">Money lent</span>
          <strong>{formatPaise(snapshot.lentPaise)}</strong>
          <p>Tracked receivables are not expenses.</p>
        </article>
        <article className="panel finance-summary-card">
          <span className="summary-label">Money borrowed</span>
          <strong>{formatPaise(snapshot.borrowedPaise)}</strong>
          <p>Borrowings are not counted as income.</p>
        </article>
        <article className="panel finance-summary-card">
          <span className="summary-label">Monthly cash position</span>
          <strong>{formatPaise(snapshot.incomePaise - snapshot.expensePaise)}</strong>
          <p>Income minus ordinary expenses.</p>
        </article>
      </section>

      <section className="panel transactions-panel" id="transactions">
        <div className="panel-heading accounts-heading">
          <div><h2>Recent transactions</h2><p>{loaded ? "Stored locally in IndexedDB" : "Loading local records..."}</p></div>
          <button className="text-link" type="button" onClick={() => setShowForm(true)}>Add new <span>→</span></button>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th scope="col">Description</th><th scope="col">Type</th><th scope="col">Category</th><th scope="col">Date</th><th scope="col">Amount</th></tr></thead>
            <tbody>
              {[...transactions].sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)).map((transaction) => (
                <tr key={transaction.id}>
                  <td><strong>{transaction.description}</strong></td>
                  <td><span className={`status-pill status-${transaction.kind === "expense" ? "overdue" : "in-progress"}`}>{kindLabels[transaction.kind]}</span></td>
                  <td>{categoryLabels[transaction.category]}</td>
                  <td>{transaction.transactionDate}</td>
                  <td className="amount-cell">{transaction.kind === "expense" ? "−" : "+"}{formatPaise(transaction.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showForm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowForm(false);
        }}>
          <section className="transaction-modal" role="dialog" aria-modal="true" aria-labelledby="transaction-title">
            <div className="panel-heading"><div><h2 id="transaction-title">Add transaction</h2><p>Save a financial record on this device</p></div><button className="modal-close" type="button" aria-label="Close" onClick={() => setShowForm(false)}>×</button></div>
            <form onSubmit={addTransaction} className="transaction-form">
              <label>Type<select value={kind} onChange={(event) => setKind(event.target.value as FinanceTransactionKind)}><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option><option value="lent">Money lent</option><option value="borrowed">Money borrowed</option><option value="repayment">Repayment</option><option value="savings">Savings</option></select></label>
              <label>Amount (₹)<input inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
              <label>Category<select value={category} onChange={(event) => setCategory(event.target.value as FinanceCategory)}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="For example: Monthly salary" /></label>
              <div className="form-actions"><button className="secondary-button" type="button" onClick={() => setShowForm(false)}>Cancel</button><button className="primary-button" type="submit">Save transaction</button></div>
            </form>
          </section>
        </div>
      )}

      <footer className="page-footer">DhanSetu <span>·</span> Local demo · Synthetic data only</footer>
    </>
  );
}
