import json
import re
import urllib.error
import urllib.request
from datetime import date
from decimal import Decimal

from django.conf import settings
from django.db.models import Q, Sum
from django.utils import timezone

from apps.accounts.google_auth import compute_profile_completion
from apps.finance.models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialGoal,
    FinancialLiability,
    MonthlyBudget,
)
from apps.loans.models import Loan
from apps.marketplace.models import MarketplacePost
from apps.reminders.models import Reminder


def _fmt_inr(value: Decimal) -> str:
    return f"₹{value.quantize(Decimal('0.01')):,.2f}"


def build_financial_snapshot(user) -> dict:
    today = timezone.localdate()
    month_start = date(today.year, today.month, 1)
    counted = (
        FinanceTransaction.ApprovalStatus.NOT_REQUIRED,
        FinanceTransaction.ApprovalStatus.APPROVED,
    )

    tx_month = FinanceTransaction.objects.filter(
        user=user,
        is_active=True,
        is_current=True,
        is_deleted=False,
        approval_status__in=counted,
        transaction_date__gte=month_start,
        transaction_date__lte=today,
    )
    totals = tx_month.aggregate(
        income=Sum("amount", filter=Q(kind=FinanceTransaction.Kind.INCOME)),
        expenses=Sum("amount", filter=Q(kind=FinanceTransaction.Kind.EXPENSE)),
    )
    income = totals["income"] or Decimal("0.00")
    expenses = totals["expenses"] or Decimal("0.00")
    cash_flow = income - expenses
    savings_rate = (
        (cash_flow / income * Decimal("100")).quantize(Decimal("0.01"))
        if income > 0
        else Decimal("0.00")
    )

    top_categories = list(
        tx_month.filter(kind=FinanceTransaction.Kind.EXPENSE)
        .values("category")
        .annotate(amount=Sum("amount"))
        .order_by("-amount")[:5]
    )

    balance = FinanceAccount.objects.filter(
        user=user, is_active=True, is_current=True, is_deleted=False
    ).aggregate(total=Sum("balance"))["total"] or Decimal("0.00")

    assets_qs = FinancialAsset.objects.filter(
        user=user, is_active=True, is_current=True, is_deleted=False
    )
    assets_total = assets_qs.aggregate(total=Sum("value"))["total"] or Decimal("0.00")
    asset_allocation = list(
        assets_qs.values("asset_type").annotate(amount=Sum("value")).order_by("-amount")
    )

    liabilities_total = FinancialLiability.objects.filter(
        user=user, is_active=True, is_current=True, is_deleted=False
    ).aggregate(total=Sum("outstanding_amount"))["total"] or Decimal("0.00")

    loans_qs = Loan.objects.filter(
        user=user, is_active=True, is_current=True, is_deleted=False
    )
    lent = loans_qs.filter(direction=Loan.Direction.LENT).aggregate(
        total=Sum("outstanding")
    )["total"] or Decimal("0.00")
    borrowed = loans_qs.filter(direction=Loan.Direction.BORROWED).aggregate(
        total=Sum("outstanding")
    )["total"] or Decimal("0.00")
    overdue_loans = loans_qs.filter(
        due_date__lt=today,
        outstanding__gt=0,
    ).exclude(status=Loan.Status.SETTLED).count()

    net_position = balance + assets_total + lent - borrowed - liabilities_total

    budgets_qs = MonthlyBudget.objects.filter(
        user=user,
        month=month_start,
        is_active=True,
        is_current=True,
        is_deleted=False,
    )
    budget_alerts = []
    for budget in budgets_qs:
        spent = FinanceTransaction.objects.filter(
            user=user,
            is_active=True,
            is_current=True,
            is_deleted=False,
            approval_status__in=counted,
            kind=FinanceTransaction.Kind.EXPENSE,
            category=budget.category,
            transaction_date__year=month_start.year,
            transaction_date__month=month_start.month,
        ).aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
        pct = (spent / budget.limit_amount * Decimal("100")).quantize(Decimal("0.01"))
        if pct >= Decimal("80"):
            budget_alerts.append(
                {
                    "category": budget.category,
                    "spent": str(spent),
                    "limit": str(budget.limit_amount),
                    "percent": str(pct),
                    "over": spent > budget.limit_amount,
                }
            )

    goals = list(
        FinancialGoal.objects.filter(
            user=user, is_active=True, is_current=True, is_deleted=False
        )
    )
    overdue_reminders = Reminder.objects.filter(
        user=user,
        is_active=True,
        is_current=True,
        is_deleted=False,
        status=Reminder.Status.OPEN,
        due_at__lte=timezone.now(),
    ).count()
    pending_approvals = FinanceTransaction.objects.filter(
        counterparty_user=user,
        approval_status=FinanceTransaction.ApprovalStatus.PENDING,
        is_active=True,
        is_current=True,
        is_deleted=False,
    ).count()
    active_posts = MarketplacePost.objects.filter(
        author=user,
        is_active=True,
        is_current=True,
        is_deleted=False,
        post_status=MarketplacePost.PostStatus.OPEN,
    ).count()

    return {
        "today": today.isoformat(),
        "income": income,
        "expenses": expenses,
        "cash_flow": cash_flow,
        "savings_rate": savings_rate,
        "balance": balance,
        "assets_total": assets_total,
        "asset_allocation": asset_allocation,
        "liabilities_total": liabilities_total,
        "lent": lent,
        "borrowed": borrowed,
        "overdue_loans": overdue_loans,
        "net_position": net_position,
        "top_categories": top_categories,
        "budget_alerts": budget_alerts,
        "goals_count": len(goals),
        "goals_summary": [
            {
                "name": g.name,
                "current": str(g.current_amount),
                "target": str(g.target_amount),
                "status": g.status,
            }
            for g in goals[:6]
        ],
        "overdue_reminders": overdue_reminders,
        "pending_approvals": pending_approvals,
        "active_posts": active_posts,
        "profile_completion": compute_profile_completion(user),
    }


def build_monitoring_insights(user) -> dict:
    snap = build_financial_snapshot(user)
    alerts = []
    score = 70

    if snap["pending_approvals"] > 0:
        alerts.append(
            {
                "severity": "warning",
                "title": f"{snap['pending_approvals']} transaction approval(s) waiting",
                "message": "Review and approve or reject with comments so both parties stay aligned.",
                "action_label": "Open transactions",
                "action_path": "/transactions",
            }
        )
    if snap["overdue_reminders"] > 0:
        alerts.append(
            {
                "severity": "warning",
                "title": f"{snap['overdue_reminders']} overdue reminder(s)",
                "message": "Complete them or send a follow-up via Email or WhatsApp.",
                "action_label": "View reminders",
                "action_path": "/reminders",
            }
        )
    if snap["overdue_loans"] > 0:
        score -= 10
        alerts.append(
            {
                "severity": "danger",
                "title": f"{snap['overdue_loans']} loan(s) past due date",
                "message": "Check outstanding balances and follow up with counterparties.",
                "action_label": "Review loans",
                "action_path": "/loans",
            }
        )
    for item in snap["budget_alerts"]:
        if item["over"]:
            score -= 8
            alerts.append(
                {
                    "severity": "danger",
                    "title": f"Over budget: {item['category']}",
                    "message": f"Spent ₹{item['spent']} of ₹{item['limit']} ({item['percent']}%).",
                    "action_label": "Open budgets",
                    "action_path": "/finance",
                }
            )
        else:
            alerts.append(
                {
                    "severity": "info",
                    "title": f"Approaching budget limit: {item['category']}",
                    "message": f"Used {item['percent']}% (₹{item['spent']} of ₹{item['limit']}).",
                    "action_label": "Open budgets",
                    "action_path": "/finance",
                }
            )

    if snap["savings_rate"] >= Decimal("20"):
        score += 15
    elif snap["savings_rate"] < Decimal("0"):
        score -= 12

    if len(snap["asset_allocation"]) >= 3:
        score += 10
    elif snap["assets_total"] > 0:
        alerts.append(
            {
                "severity": "info",
                "title": "Investment diversification opportunity",
                "message": "Your recorded assets sit in fewer than 3 categories. Consider diversifying across fixed deposits, mutual funds, gold, or equities based on your risk profile.",
                "action_label": "Manage assets",
                "action_path": "/finance",
            }
        )

    if not snap["profile_completion"]["is_complete"]:
        alerts.append(
            {
                "severity": "info",
                "title": f"Profile {snap['profile_completion']['percentage']}% complete",
                "message": "Finish your profile details and PAN verification for stronger trust and accurate overview comparisons.",
                "action_label": "Complete profile",
                "action_path": "/settings",
            }
        )

    score = max(0, min(100, score))
    return {
        "health_score": score,
        "summary": {
            "net_position": str(snap["net_position"]),
            "monthly_cash_flow": str(snap["cash_flow"]),
            "savings_rate": str(snap["savings_rate"]),
            "assets_total": str(snap["assets_total"]),
            "pending_approvals": snap["pending_approvals"],
            "overdue_reminders": snap["overdue_reminders"],
            "overdue_loans": snap["overdue_loans"],
            "active_posts": snap["active_posts"],
        },
        "alerts": alerts,
        "alert_count": len(alerts),
        "llm_configured": bool(
            getattr(settings, "GEMINI_API_KEY", "") or getattr(settings, "OPENAI_API_KEY", "")
        ),
    }


def _try_llm_reply(question: str, snap: dict) -> tuple[str, str] | None:
    context = {
        "today": snap["today"],
        "net_position_inr": str(snap["net_position"]),
        "monthly_income_inr": str(snap["income"]),
        "monthly_expenses_inr": str(snap["expenses"]),
        "monthly_cash_flow_inr": str(snap["cash_flow"]),
        "savings_rate_pct": str(snap["savings_rate"]),
        "account_balances_inr": str(snap["balance"]),
        "assets_total_inr": str(snap["assets_total"]),
        "asset_allocation": [
            {"type": a["asset_type"], "amount_inr": str(a["amount"])}
            for a in snap["asset_allocation"]
        ],
        "liabilities_inr": str(snap["liabilities_total"]),
        "money_lent_inr": str(snap["lent"]),
        "money_borrowed_inr": str(snap["borrowed"]),
        "overdue_loans": snap["overdue_loans"],
        "budget_alerts": snap["budget_alerts"],
        "goals": snap["goals_summary"],
        "pending_approvals": snap["pending_approvals"],
        "overdue_reminders": snap["overdue_reminders"],
        "top_expense_categories": [
            {"category": c["category"], "amount_inr": str(c["amount"])}
            for c in snap["top_categories"]
        ],
    }
    system_prompt = (
        "You are DhanSetu AI, a helpful, concise personal finance and investment monitoring assistant "
        "for an Indian fintech app (INR currency). Use only the provided sanitized snapshot for user-specific "
        "numbers. Never give guaranteed returns or regulated tax/legal advice; include a brief caution when "
        "discussing investing or lending. Snapshot: "
        + json.dumps(context)
    )

    gemini_key = getattr(settings, "GEMINI_API_KEY", "").strip()
    if gemini_key:
        model = getattr(settings, "GEMINI_MODEL", "gemini-2.0-flash").strip()
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={gemini_key}"
        payload = json.dumps(
            {
                "contents": [
                    {
                        "role": "user",
                        "parts": [{"text": f"{system_prompt}\n\nUser question: {question}"}],
                    }
                ],
                "generationConfig": {"temperature": 0.4, "maxOutputTokens": 450},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            if text:
                return text, "gemini"
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError):
            pass

    openai_key = getattr(settings, "OPENAI_API_KEY", "").strip()
    if openai_key:
        model = getattr(settings, "OPENAI_MODEL", "gpt-4o-mini").strip()
        payload = json.dumps(
            {
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": question},
                ],
                "temperature": 0.4,
                "max_tokens": 450,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.openai.com/v1/chat/completions",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {openai_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text = data["choices"][0]["message"]["content"].strip()
            if text:
                return text, "openai"
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError):
            pass

    return None


def _interest_calculation_hint(question: str) -> str | None:
    lower = question.lower()
    if not any(word in lower for word in ("interest", "emi", "return", "compound", "profit")):
        return None
    numbers = [Decimal(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", question)]
    if len(numbers) < 2:
        return None
    principal = numbers[0]
    rate = numbers[1]
    years = numbers[2] if len(numbers) >= 3 else Decimal("1")
    if principal <= 0 or rate < 0 or rate > 100 or years <= 0 or years > 100:
        return None
    simple_interest = (principal * rate * years / Decimal("100")).quantize(Decimal("0.01"))
    total_simple = principal + simple_interest
    annual_rate = rate / Decimal("100")
    compound_total = (principal * ((Decimal("1") + annual_rate) ** int(years))).quantize(
        Decimal("0.01")
    ) if years == int(years) and years <= 50 else None
    lines = [
        f"Quick calculation for {_fmt_inr(principal)} at {rate}% p.a. over {years} year(s):",
        f"• Simple interest: {_fmt_inr(simple_interest)} (total {_fmt_inr(total_simple)})",
    ]
    if compound_total is not None:
        lines.append(
            f"• Annual compound total: {_fmt_inr(compound_total)} (gain {_fmt_inr(compound_total - principal)})"
        )
    lines.append("Note: Estimates exclude taxes, fees, and repayment timing differences.")
    return "\n".join(lines)


def answer_question(user, question: str) -> tuple[str, str]:
    snap = build_financial_snapshot(user)
    llm_result = _try_llm_reply(question, snap)
    if llm_result is not None:
        return llm_result

    lower = question.lower()
    calc_hint = _interest_calculation_hint(question)
    if calc_hint:
        return calc_hint, "dhansetu_live"

    if any(w in lower for w in ("net worth", "net position", "summary", "overview", "status")):
        return (
            f"Here is your live DhanSetu snapshot (as of {snap['today']}):\n"
            f"• Tracked net position: {_fmt_inr(snap['net_position'])}\n"
            f"• Account balances: {_fmt_inr(snap['balance'])} | Assets: {_fmt_inr(snap['assets_total'])}\n"
            f"• Money lent: {_fmt_inr(snap['lent'])} | Money borrowed: {_fmt_inr(snap['borrowed'])}\n"
            f"• Liabilities: {_fmt_inr(snap['liabilities_total'])}\n"
            f"• This month: Income {_fmt_inr(snap['income'])}, Expenses {_fmt_inr(snap['expenses'])}, "
            f"Cash flow {_fmt_inr(snap['cash_flow'])} (Savings rate {snap['savings_rate']}%).",
            "dhansetu_live",
        )

    if any(w in lower for w in ("invest", "portfolio", "asset", "diversif", "risk")):
        if snap["asset_allocation"]:
            breakdown = ", ".join(
                f"{item['asset_type'].replace('_', ' ')}: {_fmt_inr(item['amount'])}"
                for item in snap["asset_allocation"]
            )
        else:
            breakdown = "No recorded assets yet."
        return (
            f"Investment monitor ({_fmt_inr(snap['assets_total'])} total recorded assets):\n"
            f"• Allocation: {breakdown}\n"
            f"• Categories held: {len(snap['asset_allocation'])}\n"
            f"• Active marketplace posts: {snap['active_posts']}\n"
            "Tip: Balancing liquid cash, fixed-income instruments, and long-term growth assets helps manage risk. "
            "If you collaborate through the Community page, always verify counterparties and confirm every transaction inside DhanSetu. "
            "(Informational guidance only, not regulated investment advice.)",
            "dhansetu_live",
        )

    if any(w in lower for w in ("budget", "spend", "expense", "category")):
        cats = ", ".join(
            f"{c['category']}: {_fmt_inr(c['amount'])}" for c in snap["top_categories"]
        ) or "No expenses recorded this month."
        alerts_text = (
            "\n• Budget alerts: "
            + "; ".join(
                f"{a['category']} at {a['percent']}% (₹{a['spent']} / ₹{a['limit']})"
                for a in snap["budget_alerts"]
            )
            if snap["budget_alerts"]
            else "\n• All active monthly budgets are currently under 80%."
        )
        return (
            f"Spending check this month ({_fmt_inr(snap['expenses'])} total):\n"
            f"• Top categories: {cats}{alerts_text}",
            "dhansetu_live",
        )

    if any(w in lower for w in ("loan", "lent", "borrow", "owe", "repay", "approv", "pending")):
        return (
            f"Loans & approvals monitor:\n"
            f"• Money owed to you (lent): {_fmt_inr(snap['lent'])}\n"
            f"• Money you owe (borrowed): {_fmt_inr(snap['borrowed'])}\n"
            f"• Overdue loans: {snap['overdue_loans']}\n"
            f"• Pending two-party transaction approvals awaiting your decision: {snap['pending_approvals']}\n"
            "Tip: Use counterparty username when adding shared transactions so both sides confirm with Approve/Reject comments in-app.",
            "dhansetu_live",
        )

    if any(w in lower for w in ("goal", "saving", "save")):
        goals_text = (
            "\n".join(
                f"• {g['name']}: ₹{g['current']} / ₹{g['target']} ({g['status']})"
                for g in snap["goals_summary"]
            )
            if snap["goals_summary"]
            else "• No savings goals created yet. Add one under My finance → Savings goals."
        )
        return (
            f"Savings snapshot (rate this month: {snap['savings_rate']}%):\n{goals_text}",
            "dhansetu_live",
        )

    if any(w in lower for w in ("remind", "mail", "email", "whatsapp", "notify")):
        return (
            f"Reminders & communication:\n"
            f"• You currently have {snap['overdue_reminders']} overdue reminder(s).\n"
            "• Open Reminders or Loans to send follow-ups directly via Email or WhatsApp.",
            "dhansetu_live",
        )

    if any(w in lower for w in ("pan", "encrypt", "safe", "secur", "privacy", "google")):
        return (
            "DhanSetu security highlights:\n"
            "• PAN is encrypted with Fernet before storage and only the last 4 digits are ever shown.\n"
            "• Private chat messages, transaction notes/comments, and communication logs are encrypted at rest.\n"
            "• Two-party transactions require explicit counterparty approval or rejection with comments in-app.\n"
            "• Sessions use HttpOnly cookies with CSRF protection.",
            "dhansetu_live",
        )

    return (
        f"I checked your live DhanSetu data: Net position is {_fmt_inr(snap['net_position'])}, "
        f"monthly cash flow is {_fmt_inr(snap['cash_flow'])} (savings rate {snap['savings_rate']}%), "
        f"with {snap['pending_approvals']} pending approval(s) and {snap['overdue_reminders']} overdue reminder(s).\n\n"
        "Ask me about:\n"
        "• Your net position, spending, budgets, or savings goals\n"
        "• Investment monitoring & asset allocation\n"
        "• Loans, pending approvals, or overdue reminders\n"
        "• Interest math (e.g. 'interest on 100000 at 7 for 2 years')\n"
        "• Security, encryption, Email/WhatsApp, or Community offers",
        "dhansetu_live",
    )
