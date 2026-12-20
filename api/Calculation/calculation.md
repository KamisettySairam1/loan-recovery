# UI calculation guide

This note explains the numbers and progress indicators shown in DhanSetu. It is intended as a plain-language reference, not financial or tax advice.

## Shared rules

- Reports include business records that are active, current, and not deleted.
- Monetary totals use exact decimal amounts. The current API uses INR by default and does not convert currencies.
- Historical, disabled, or deleted versions are not included in the live totals.
- Cash-flow and savings calculations include transaction kinds `income` and `expense` only; transfers, savings entries, lending, borrowing, and repayments are not counted as either.

## Overview and Reports

Both pages use the financial summary API. The Overview shows profile income separately from transaction totals; Reports focuses on recorded activity and balances.

| Page | UI value | Calculation | Data used |
| --- | --- | --- |
| Overview & Reports | Income this month | Sum of income transactions dated from the first of this month through today | Active, current, non-deleted transactions of kind `income` |
| Overview & Reports | Expenses this month | Sum of expense transactions over the same date range | Active, current, non-deleted transactions of kind `expense` |
| Overview & Reports | Cash flow / Net cash flow this month | Income this month − expenses this month | The transaction totals above |
| Overview | Savings rate | `(income − expenses) ÷ income × 100` | Shown as `0.00%` when recorded income is zero; otherwise rounded to two decimal places |
| Overview | Annual gross income | Displayed as entered in Account preferences | User-reported annual gross income; not inferred from transactions |
| Overview | Monthly take-home pay | Displayed as entered in Account preferences | User-reported monthly amount after deductions |
| Overview | Estimated take-home remaining | Monthly take-home pay − expenses recorded this month | Not shown as a number when monthly take-home pay has not been entered; does not add transaction income again |
| Overview | Category spending chart | Sum of this month’s expense transactions per category | Same active/current/non-deleted date range; categories are ordered by amount. Each bar width is that category’s amount divided by the largest category amount, expressed as a percentage |
| Overview & Reports | Six-month cash-flow chart | Monthly income and expense totals for the current month and preceding five months | Active/current/non-deleted transactions dated through today |
| Overview & Reports | Account balances | Sum of tracked account balances | Active, current, non-deleted accounts |
| Overview | Recorded assets | Sum of recorded asset values | Active, current, non-deleted assets |
| Overview | Recorded liabilities | Sum of outstanding liability amounts | Active, current, non-deleted liabilities |
| Overview & Reports | Money lent / borrowed | Sum of outstanding loan amounts for each direction | Active, current, non-deleted loans |
| Overview | Tracked net position | Account balances + recorded assets + money lent − money borrowed − recorded liabilities | Uses the totals listed above; excludes unrecorded assets, debts, and future income |

## My finance

| UI value | Calculation |
| --- | --- |
| Budget actual spending | Sum of active, current, non-deleted expense transactions with the same category and calendar month as the budget |
| Budget progress bar | `actual spending ÷ monthly limit × 100`, capped visually at 100%; the displayed spent amount is not capped |
| Over-budget state | Actual spending is greater than the monthly limit |
| Savings-goal progress | `saved so far ÷ target amount × 100`, capped at 100% and displayed as a whole percent (fractional percent is truncated) |

Budget matching uses the transaction category and calendar month. It includes matching transactions anywhere in that month, including future-dated entries. Use the same category on the budget and its transactions for the comparison to work.

## Groups

| UI value | Calculation |
| --- | --- |
| Member count | Number of distinct active, current, non-deleted members in the group |
| Contributed | Sum of active, current, non-deleted contributions for the group |

## Reminders

- **Due** counts current, active reminders that are open and whose due time has passed.
- **Upcoming** counts current, active reminders that are open and whose due time is in the future.
- **Completed** is the number of current, active reminders minus due and upcoming reminders.
- An open reminder’s list badge is overdue when its due time has passed; otherwise it is upcoming.

## Values that are entered, not calculated

Transaction amounts, account balances, asset values, liability amounts, budget limits, goal targets, and profile income are stored values supplied or edited by the user. A new loan’s outstanding amount starts at its principal; repayment allocation is not implemented, so outstanding balances are not automatically reduced. DhanSetu does not infer or update these values from other records.

## Limitations

- Take-home remaining compares the profile amount with expenses recorded so far this calendar month. It is an estimate, not a forecast, and does not include spending that has not been recorded.
- Cash flow and savings rate use recorded transaction income. Take-home remaining uses the profile’s monthly take-home amount instead, so the two measures have different inputs.
- No exchange-rate conversion is applied. Comparisons are meaningful when the included amounts use the same currency.
