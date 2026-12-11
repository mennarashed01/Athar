"""Plain-language insights. Every sentence is built from the analysis numbers - nothing is hard-coded to the mock-up values."""
import calendar

# One action per segment. Phase 6 (Recommendations) reuses this catalog.
SEGMENT_ACTIONS = {
    "Champions": {"title": "VIP early access and rewards", "priority": "High",
                  "insight": "Reward Champions with early access to new products."},
    "Lost": {"title": "Win-back email with a discount", "priority": "High",
             "insight": "Test a win-back offer for Lost customers."},
    "Loyal": {"title": "Loyalty points and upsell", "priority": "Medium",
              "insight": "Use loyalty points and relevant bundles to encourage repeat orders from Loyal customers."},
    "At Risk": {"title": "Starter bundle for another purchase", "priority": "Medium",
                "insight": "Test a starter bundle to encourage another purchase from At Risk customers."},
}
DASHBOARD_ACTION_ORDER = ["Champions", "Lost", "Loyal", "At Risk"]


def seg_label(name: str) -> str:
    """'Champions account for...' but 'Loyal customers account for...'."""
    return name if name == "Champions" else f"{name} customers"


def rounded_shares(values: dict[str, float]) -> dict[str, int]:
    """Whole-number percentages that add up to exactly 100 (largest-remainder method), like the donut labels in the UI."""
    total = sum(values.values())
    if total <= 0:
        return {k: 0 for k in values}
    scaled = {k: v / total * 100 for k, v in values.items()}
    out = {k: int(v) for k, v in scaled.items()}
    leftover = 100 - sum(out.values())
    for k in sorted(scaled, key=lambda k: scaled[k] - out[k], reverse=True)[:leftover]:
        out[k] += 1
    return out


def month_name(ym: str) -> str:
    return calendar.month_name[int(ym.split("-")[1])]


def build_key_insights(segments: list[dict], monthly: list[dict], cust_pct: dict, rev_pct: dict) -> dict:
    top = max(segments, key=lambda s: s["revenue_share"])
    name = top["segment"]
    headline = f"{seg_label(name)} account for {rev_pct[name]}% of revenue."
    link = "but generate" if rev_pct[name] > cust_pct[name] else "and generate"
    insights = [{"kind": "revenue_concentration",
                 "text": f"{seg_label(name)} make up {cust_pct[name]}% of customers {link} {rev_pct[name]}% of revenue."}]
    if monthly and max(m["revenue"] for m in monthly) > 0:
        best = max(monthly, key=lambda m: m["revenue"])
        insights.append({"kind": "best_month", "text": f"Monthly revenue was highest in {month_name(best['month'])}."})
    present = {s["segment"] for s in segments if s["customers"] > 0}
    focus = "Lost" if "Lost" in present else next((n for n in DASHBOARD_ACTION_ORDER if n in present), None)
    if focus:
        insights.append({"kind": "action", "text": SEGMENT_ACTIONS[focus]["insight"]})
    return {"headline": headline, "insights": insights}


# ---- Phase 5: texts used on the Segment profile cards / dialogs (wording follows the UI) ----
SEGMENT_INFO = {
    "Champions": {
        "slug": "champions", "card_action": "Reward with VIP early access.", "cta_label": "Review VIP action",
        "description": "Champions order often, bought recently and spend the most. Reward them with early access "
                       "and measure repeat orders and revenue per customer."},
    "Loyal": {
        "slug": "loyal", "card_action": "Offer points on repeat purchases.", "cta_label": "Review loyalty action",
        "description": "Loyal customers place repeat orders. Test points or relevant bundles and track order frequency and spend."},
    "At Risk": {
        "slug": "at-risk", "card_action": "Test a starter bundle.", "cta_label": "View all recommendations",
        "description": "At Risk customers bought relatively recently but order less often and spend less. "
                       "Test a starter bundle to encourage another purchase. Track repeat purchase and average order value."},
    "Lost": {
        "slug": "lost", "card_action": "Send a targeted win-back offer.", "cta_label": "View recommendations",
        "description": "Lost customers haven't ordered in a long time. Test a win-back offer with customers who gave consent. "
                       "Track reactivation and net revenue after discounts."},
}
SLUGS = {v["slug"]: name for name, v in SEGMENT_INFO.items()}


def slug_to_name(slug: str) -> str | None:
    return SLUGS.get(slug.strip().lower().replace("_", "-").replace(" ", "-"))


def fmt_num(x: float) -> str:
    """9.0 -> '9', 4.4 -> '4.4' (the UI shows '9 orders' and '4.4 orders')."""
    return f"{x:.1f}".rstrip("0").rstrip(".")


def segment_card(s: dict, cust_pct: dict, rev_pct: dict) -> dict:
    n = s["segment"]
    info, action = SEGMENT_INFO[n], SEGMENT_ACTIONS[n]
    return {**s, "slug": info["slug"], "customer_share_label": cust_pct[n], "revenue_share_label": rev_pct[n],
            "short_action": info["card_action"], "description": info["description"],
            "action": {"title": action["title"], "priority": action["priority"], "cta_label": info["cta_label"]}}


def what_this_means(segments: list[dict], currency: str) -> list[str]:
    by = {s["segment"]: s for s in segments if s["customers"] > 0}
    out = []
    if "Champions" in by:
        c = by["Champions"]
        out.append(f"Retain Champions with early access. They average {fmt_num(c['avg_frequency'])} orders "
                   f"and spend {currency} {c['avg_monetary']:,.0f} each.")
    if "Lost" in by:
        out.append(f"Test a win-back offer for Lost customers. They last ordered {by['Lost']['avg_recency']:.0f} days ago on average.")
    if "Loyal" in by:
        out.append("Use loyalty points and relevant bundles to encourage repeat orders from Loyal customers.")
    if "At Risk" in by:
        out.append("Test a starter bundle for At Risk customers to encourage another purchase.")
    return out
