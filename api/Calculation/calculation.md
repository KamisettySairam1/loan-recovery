# UI calculation guide

This note explains the numbers, scores, and progress indicators shown in DhanSetu. It is intended as a plain-language reference, not financial, legal, or tax advice.

## Shared rules

- Reports include business records that are active (`active_flag=true`), current (`current_flag=true`), and not deleted (`delete_flag=false`).
- **Two-party confirmation rule:** Transaction totals (Overview, Reports, AI snapshots, and Budget `actual_spending`) include **only** transactions with `approval_status` in `("not_required", "approved")`. Transactions that are `pending_approval` or `rejected` are excluded until confirmed.
- Monetary totals use exact Python `Decimal` / PostgreSQL `NUMERIC(14,2)` values (and `BigInt` paise math in frontend progress bars). The current API uses INR (`₹`) by default and does not convert currencies.
- Historical, disabled, or deleted versions are excluded from live totals.
- Date-window checks in the summary API and AI snapshot use `timezone.localdate()` (server configured timezone, currently `UTC`).
- Cash-flow and savings calculations include transaction kinds `income` and `expense` only; transfers, savings entries, lending, borrowing, and repayments are not counted as either.

## Overview and Reports

Both pages use `/api/v1/reports/summary/`. The Overview shows profile income separately from transaction totals; Reports focuses on recorded activity and balances.

| Page | UI value | Calculation | Data used |
| --- | --- | --- | --- |
| Overview & Reports | Income this month | Sum of income transactions dated from the first of this month through today | Active, current, non-deleted, counted (`not_required`/`approved`) transactions of kind `income` |
| Overview & Reports | Expenses this month | Sum of expense transactions over the same date range | Active, current, non-deleted, counted transactions of kind `expense` |
| Overview & Reports | Cash flow / Net cash flow this month | `income − expenses` | The transaction totals above |
| Overview | Savings rate | `(income − expenses) ÷ income × 100` | `0.00%` when recorded income is zero; otherwise quantized to 2 decimal places |
| Overview | Annual gross income | Displayed as entered in Account preferences | User-reported annual gross income; not inferred from transactions |
| Overview | Monthly take-home pay | Displayed as entered in Account preferences | User-reported monthly amount after deductions |
| Overview | Estimated take-home remaining | `monthly_take_home_income − expenses` | `null` (not shown as a number) when take-home pay is not set; does not add transaction income again |
| Overview | Category spending chart | Sum of this month’s expense transactions per category | Same date range and counted filter; ordered descending by amount. Bar width = `category ÷ largest_category × 100%` |
| Overview & Reports | Six-month cash-flow chart | Monthly income and expense totals for current month and preceding five months | Active, current, non-deleted, counted transactions dated through today |
| Overview & Reports | Account balances | Sum of tracked account balances | Active, current, non-deleted accounts |
| Overview | Recorded assets | Sum of recorded asset values | Active, current, non-deleted assets |
| Overview | Recorded liabilities | Sum of outstanding liability amounts | Active, current, non-deleted liabilities |
| Overview & Reports | Money lent / borrowed | Sum of outstanding loan amounts for each direction | Active, current, non-deleted loans |
| Overview | Tracked net position | `account_balances + assets + money_lent − money_borrowed − liabilities` | Uses the totals listed above; excludes unrecorded assets, debts, and future income |

## My finance

| UI value | Calculation |
| --- | --- |
| Budget actual spending | Sum of active, current, non-deleted, counted (`not_required`/`approved`) `expense` transactions with the exact same `category` slug and calendar `(year, month)` as the budget |
| Budget progress bar | `actual_spending ÷ limit_amount × 100`, truncated integer via `BigInt` paise math and capped visually at `100%`; the displayed spent amount is not capped |
| Over-budget state | `actual_spending > limit_amount` |
| Savings-goal progress | `current_amount ÷ target_amount × 100`, truncated integer via `BigInt` paise math and capped at `100%` |

Budget matching uses exact case-sensitive `category` slug equality and calendar month. It includes matching counted transactions anywhere in that month, **including future-dated entries** (unlike the Overview monthly pulse, which stops at `today`).

## Profile completion progress

Computed server-side in `api/apps/accounts/google_auth.py` (`compute_profile_completion`) and exposed in both `/api/v1/auth/session/` and `/api/v1/auth/profile/`:

| Field | Weight | Completion rule |
| --- | --- | --- |
| First name | `15%` | Non-empty trimmed string |
| Last name | `10%` | Non-empty trimmed string |
| Email address | `15%` | Non-empty trimmed string |
| Mobile number | `15%` | Non-empty trimmed string |
| Annual gross income | `15%` | Value is not `null` |
| Monthly take-home pay | `15%` | Value is not `null` |
| PAN verification | `15%` | `pan_encrypted` is non-empty |

Total = **100%**. `is_complete` is `true` only when `percentage === 100`.

## Floating AI Assistant — Monitoring Score & Interest Estimates

Implemented in `api/apps/assistant/services.py`:

- **Financial Health Score (0–100):**
  - Starts at base `70`.
  - `+15` if `savings_rate >= 20%`; `-12` if `savings_rate < 0%`.
  - `+10` if recorded active assets span `3` or more distinct `asset_type` categories.
  - `-10` if one or more active loans are past `due_date` with `outstanding > 0` and status not `settled`.
  - `-8` for each active current-month budget where `actual_spending > limit_amount`.
  - Clamped to `[0, 100]`.
- **Budget monitoring alerts:** Triggered when current-month spending reaches `>= 80%` of `limit_amount` (`info` for 80–100%, `danger` when `> 100%`).
- **Quick interest calculator (in chat Q&A):**
  - Simple interest: `P × R × T ÷ 100` (exact `Decimal`, rounded to 2 decimal places).
  - Annual compound total (when `T` is a whole number `<= 50`): `P × (1 + R ÷ 100)^T`.
  - Estimates exclude taxes, fees, and repayment timing differences.

## Groups

| UI value | Calculation |
| --- | --- |
| Member count | Number of distinct active, current, non-deleted members in the group |
| Contributed | Sum of active, current, non-deleted contributions for the group |

## Reminders

- **Due / Overdue:** current, active reminders with `status = "open"` and `due_at <= now` (refreshed every 30 seconds in the UI).
- **Upcoming:** current, active reminders with `status = "open"` and `due_at > now`.
- **Completed:** total current, active reminders minus due and upcoming reminders.

## Values that are entered, not calculated

Transaction amounts, account balances, asset values, liability amounts, budget limits, goal targets, profile income, and community post terms (amount, interest rate, tenure, expected return) are user-supplied values. A new loan’s outstanding amount initializes to its principal; repayment allocation is not yet automated.

## Limitations

- Take-home remaining compares profile take-home pay with recorded expenses through today. It is a snapshot, not a forecast.
- Cash flow and savings rate use recorded transaction income; take-home remaining uses profile monthly take-home pay.
- No currency exchange-rate conversion is applied.
- Community posts are peer-to-peer informational listings and do not represent regulated lending, escrow, or guaranteed returns.
