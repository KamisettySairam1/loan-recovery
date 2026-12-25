"""Banking-grade reducing-balance loan calculations & indicative reference rates.

Indicative rates are clearly labeled estimates so users who don't remember their
exact floating rate can still model realistic EMIs and rate-shock scenarios.
Always verify actual rates against the bank sanction letter or statement.
"""

from __future__ import annotations

import math
from decimal import Decimal

# Typical indicative annual rates (%) by loan category when user hasn't entered one yet.
CATEGORY_INDICATIVE_RATES: dict[str, dict[str, object]] = {
    "home_loan": {
        "default_rate": 8.65,
        "range": "8.35% – 9.50%",
        "default_benchmark": "RBI Repo (EBLR)",
        "typical_tenure_months": 240,
    },
    "car_loan": {
        "default_rate": 9.10,
        "range": "8.70% – 10.50%",
        "default_benchmark": "Fixed / Bank MCLR",
        "typical_tenure_months": 60,
    },
    "personal_loan": {
        "default_rate": 11.50,
        "range": "10.50% – 16.00%",
        "default_benchmark": "Fixed / Bank Base Rate",
        "typical_tenure_months": 36,
    },
    "education_loan": {
        "default_rate": 9.25,
        "range": "8.50% – 11.50%",
        "default_benchmark": "RBI Repo (EBLR)",
        "typical_tenure_months": 120,
    },
    "business_loan": {
        "default_rate": 12.00,
        "range": "10.00% – 16.00%",
        "default_benchmark": "MCLR / SOFR / Prime",
        "typical_tenure_months": 60,
    },
    "gold_loan": {
        "default_rate": 9.50,
        "range": "8.80% – 12.00%",
        "default_benchmark": "Fixed / MCLR",
        "typical_tenure_months": 12,
    },
    "credit_card_emi": {
        "default_rate": 15.00,
        "range": "12.00% – 24.00%",
        "default_benchmark": "Fixed Card APR",
        "typical_tenure_months": 12,
    },
    "informal_personal": {
        "default_rate": 0.0,
        "range": "0% (custom)",
        "default_benchmark": "",
        "typical_tenure_months": 12,
    },
    "other": {
        "default_rate": 10.00,
        "range": "Custom",
        "default_benchmark": "",
        "typical_tenure_months": 24,
    },
}

# Optional lender-specific indicative home-loan / typical adjustments (% p.a.).
# Users can type ANY bank globally; unknown institutions fall back to category defaults.
INSTITUTION_HOME_RATES: dict[str, float] = {
    "sbi": 8.50,
    "state bank of india": 8.50,
    "hdfc": 8.75,
    "hdfc bank": 8.75,
    "icici": 8.75,
    "icici bank": 8.75,
    "axis": 8.75,
    "axis bank": 8.75,
    "kotak": 8.70,
    "kotak mahindra": 8.70,
    "pnb": 8.45,
    "punjab national bank": 8.45,
    "bank of baroda": 8.40,
    "canara bank": 8.45,
    "union bank": 8.40,
    "idfc first": 8.85,
    "chase": 6.50,
    "bank of america": 6.60,
    "wells fargo": 6.55,
    "hsbc": 4.95,
    "barclays": 4.85,
    "lloyds": 4.90,
    "citibank": 6.40,
    "dbs": 3.00,
    "emirates nbd": 4.50,
}


def resolve_effective_rate(loan) -> tuple[float, bool]:
    """Return (annual_rate_percent, is_estimated)."""
    if loan.interest_rate_type == "interest_free":
        return 0.0, False
    if loan.annual_interest_rate is not None:
        return float(loan.annual_interest_rate), False
    inst = (loan.lender_institution or loan.counterparty_name or "").strip().lower()
    if loan.loan_category == "home_loan":
        for key, rate in INSTITUTION_HOME_RATES.items():
            if key in inst:
                return rate, True
    cat_info = CATEGORY_INDICATIVE_RATES.get(loan.loan_category, CATEGORY_INDICATIVE_RATES["other"])
    return float(cat_info["default_rate"]), True


def calculate_emi(principal: float, annual_rate_pct: float, tenure_months: int) -> float:
    if principal <= 0 or tenure_months <= 0:
        return 0.0
    if annual_rate_pct <= 0:
        return round(principal / tenure_months, 2)
    r = annual_rate_pct / 12.0 / 100.0
    factor = (1.0 + r) ** tenure_months
    return round(principal * r * factor / (factor - 1.0), 2)


def solve_tenure_months(principal: float, annual_rate_pct: float, emi: float) -> int | None:
    """Months needed to repay principal at annual_rate_pct keeping EMI fixed."""
    if principal <= 0 or emi <= 0:
        return None
    if annual_rate_pct <= 0:
        return math.ceil(principal / emi)
    r = annual_rate_pct / 12.0 / 100.0
    min_emi = principal * r
    if emi <= min_emi:
        return None  # Negative amortization — EMI does not even cover monthly interest!
    n = math.log(emi / (emi - min_emi)) / math.log(1.0 + r)
    return math.ceil(n)


def build_yearly_schedule(principal: float, annual_rate_pct: float, tenure_months: int) -> list[dict]:
    if principal <= 0 or tenure_months <= 0:
        return []
    emi = calculate_emi(principal, annual_rate_pct, tenure_months)
    r = max(0.0, annual_rate_pct) / 12.0 / 100.0
    balance = principal
    rows: list[dict] = []

    year = 1
    while balance > 0.01 and year <= math.ceil(tenure_months / 12.0) + 1:
        opening = balance
        principal_paid = 0.0
        interest_paid = 0.0
        months_in_year = 0
        for _ in range(12):
            if balance <= 0.01 or ((year - 1) * 12 + months_in_year) >= tenure_months:
                break
            interest = balance * r
            payment = emi if balance + interest > emi else balance + interest
            if ((year - 1) * 12 + months_in_year) == tenure_months - 1:
                payment = balance + interest
            principal_part = payment - interest
            balance = max(0.0, balance - principal_part)
            principal_paid += principal_part
            interest_paid += interest
            months_in_year += 1
        if months_in_year == 0:
            break
        rows.append(
            {
                "year": year,
                "months": months_in_year,
                "opening_balance": round(opening, 2),
                "principal_paid": round(principal_paid, 2),
                "interest_paid": round(interest_paid, 2),
                "total_paid": round(principal_paid + interest_paid, 2),
                "closing_balance": round(balance, 2),
            }
        )
        year += 1
    return rows


def build_floating_stress_test(principal: float, base_rate_pct: float, tenure_months: int) -> list[dict]:
    if principal <= 0 or tenure_months <= 0:
        return []
    base_emi = calculate_emi(principal, base_rate_pct, tenure_months)
    base_total_interest = round(max(0.0, base_emi * tenure_months - principal), 2)
    scenarios = []
    for delta in (-0.5, 0.0, 0.5, 1.0, 2.0):
        rate = max(0.0, round(base_rate_pct + delta, 3))
        emi = calculate_emi(principal, rate, tenure_months)
        total_interest = round(max(0.0, emi * tenure_months - principal), 2)
        same_emi_months = solve_tenure_months(principal, rate, base_emi)
        scenarios.append(
            {
                "delta_pct": delta,
                "label": "Current" if delta == 0 else f"{delta:+.1f}%",
                "annual_rate": rate,
                "emi": emi,
                "emi_delta": round(emi - base_emi, 2),
                "total_interest": total_interest,
                "interest_delta": round(total_interest - base_total_interest, 2),
                "same_emi_tenure_months": same_emi_months,
                "same_emi_negative_amort": same_emi_months is None,
            }
        )
    return scenarios


def summarize_loan(loan) -> dict:
    principal = float(loan.outstanding if loan.outstanding and loan.outstanding > 0 else loan.principal)
    orig_principal = float(loan.principal)
    rate_pct, is_estimated = resolve_effective_rate(loan)
    cat_info = CATEGORY_INDICATIVE_RATES.get(loan.loan_category, CATEGORY_INDICATIVE_RATES["other"])
    tenure = loan.tenure_months if (loan.has_monthly_repayment and loan.tenure_months) else None

    if tenure and loan.has_monthly_repayment:
        computed_emi = calculate_emi(orig_principal, rate_pct, tenure)
        effective_emi = float(loan.monthly_emi) if loan.monthly_emi else computed_emi
        total_payable = round(effective_emi * tenure + float(loan.processing_fee or 0), 2)
        total_interest = round(max(0.0, effective_emi * tenure - orig_principal), 2)
    else:
        effective_emi = float(loan.monthly_emi) if loan.monthly_emi else None
        total_interest = None
        total_payable = round(orig_principal + float(loan.processing_fee or 0), 2)

    return {
        "effective_annual_rate": round(rate_pct, 3),
        "is_rate_estimated": is_estimated,
        "indicative_range": cat_info["range"],
        "estimated_emi": effective_emi,
        "total_interest": total_interest,
        "total_payable": total_payable,
        "outstanding_principal": round(principal, 2),
    }


def decimal_safe(value) -> Decimal | None:
    if value is None:
        return None
    return Decimal(str(value))
