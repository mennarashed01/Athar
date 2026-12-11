"""KPIs + monthly revenue for the Business overview screen."""
import pandas as pd


def _pct_change(cur: float, prior: float | None) -> float | None:
    if prior is None or prior == 0:
        return None          # UI shows an em dash for "no valid comparison, including a zero baseline"
    return round((cur - prior) / prior * 100, 1)


def _totals(d: pd.DataFrame) -> dict:
    orders = d["InvoiceNo"].nunique()
    revenue = float(d["Revenue"].sum())
    return {"customers": int(d["CustomerID"].nunique()), "orders": int(orders), "revenue": revenue,
            "avg_order_value": revenue / orders if orders else 0.0}


def build_overview(d: pd.DataFrame, win: dict) -> dict:
    cur = d[d["InvoiceDate"] >= win["start"]]
    cur_t = _totals(cur)
    prior_t = None
    if win["prior_start"] is not None:
        prior = d[(d["InvoiceDate"] >= win["prior_start"]) & (d["InvoiceDate"] < win["prior_end"] + pd.Timedelta(days=1))]
        prior_t = _totals(prior) if len(prior) else None

    kpis = {}
    for key in ("customers", "orders", "revenue", "avg_order_value"):
        kpis[key] = {"value": round(cur_t[key], 2),
                     "change_pct": _pct_change(cur_t[key], prior_t[key] if prior_t else None)}

    months = pd.period_range(win["start"], win["reference_date"], freq="M")
    by_month = cur.groupby(cur["InvoiceDate"].dt.to_period("M"))["Revenue"].sum()
    monthly = [{"month": str(p), "label": p.strftime("%b"), "revenue": round(float(by_month.get(p, 0.0)), 2)} for p in months]
    best = max(monthly, key=lambda m: m["revenue"]) if monthly else None

    return {"period_start": win["start"].date().isoformat(), "period_end": win["reference_date"].date().isoformat(),
            "prior_start": win["prior_start"].date().isoformat() if win["prior_start"] is not None else None,
            "prior_end": win["prior_end"].date().isoformat() if win["prior_end"] is not None else None,
            "kpis": kpis, "monthly_revenue": monthly,
            "best_month": best["label"] if best else None}
