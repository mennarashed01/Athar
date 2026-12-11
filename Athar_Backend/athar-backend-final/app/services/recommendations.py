"""Recommendation catalog (wording follows the UI) + generation when an analysis finishes."""
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..models import AnalysisRun, Recommendation

ORDER = ["Champions", "Lost", "Loyal", "At Risk"]      # queue order: High priority first, then by catalog order

CATALOG = {
    "Champions": {
        "priority": "High", "title": "Launch VIP early access", "plan_title": "VIP early access",
        "description": "Give frequent, high-spending Champions early access to new products.",
        "steps": ["Check marketing consent.", "Prepare early access and a reward.", "Test against a holdout group."],
        "measure": "Measure repeat orders, retention and net revenue."},
    "Lost": {
        "priority": "High", "title": "Send a win-back offer", "plan_title": "Win-back offer",
        "description": "Test a win-back offer for Lost customers who haven't ordered in a long time.",
        "steps": ["Check consent and exclude recent purchasers.", "Test a win-back offer.",
                  "Compare reactivation with a holdout group."],
        "measure": "Measure net revenue after discounts."},
    "Loyal": {
        "priority": "Medium", "title": "Add loyalty points and upsell", "plan_title": "Loyalty points and upsell",
        "description": "Reward Loyal customers for repeat orders with points or relevant bundles.",
        "steps": ["Reward repeat purchases.", "Offer relevant bundles.", "Test against a holdout group."],
        "measure": "Track order frequency, spend and reward cost."},
    "At Risk": {
        "priority": "Medium", "title": "Offer a starter bundle", "plan_title": "Starter bundle",
        "description": "Test a starter bundle to encourage another purchase from At Risk customers.",
        "steps": ["Pick a low-cost starter bundle.", "Offer it to customers who ordered only once or twice.",
                  "Test against a holdout group."],
        "measure": "Track repeat purchase and average order value."},
}
PLAN_REVIEWED_MESSAGE = ("Check audience consent, campaign costs and assumptions with your team before launch. "
                         "No campaign has been sent.")


def generate(db: Session, run: AnalysisRun, segments: list[dict]) -> str:
    """Creates the queue for a finished run. Returns the sentence used in the 'ready to review' notification.
    A re-run of the *same file* keeps earlier accept / dismiss / reviewed decisions."""
    previous = {}
    for r in db.scalars(select(Recommendation).where(Recommendation.workspace == run.workspace,
                                                     Recommendation.upload_id == run.upload_id)):
        previous[r.segment] = r        # later rows (newer runs) overwrite older ones
    present = [s for s in segments if s["customers"] > 0 and s["segment"] in CATALOG]
    for s in present:
        old = previous.get(s["segment"])
        db.add(Recommendation(workspace=run.workspace, run_id=run.id, upload_id=run.upload_id, segment=s["segment"],
                              customers=s["customers"], status=old.status if old else "new",
                              plan_reviewed=old.plan_reviewed if old else False))
    names = [s["segment"] for s in segments if s["customers"] > 0]
    joined = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    return f"See suggested actions for {joined}."


def to_item(rec: Recommendation) -> dict:
    c = CATALOG[rec.segment]
    return {"id": rec.id, "segment": rec.segment, "title": c["title"], "description": c["description"],
            "customers": rec.customers, "priority": c["priority"], "status": rec.status, "plan_reviewed": rec.plan_reviewed}


def sort_key(rec: Recommendation) -> int:
    return ORDER.index(rec.segment)
