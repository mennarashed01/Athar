"""Step 2 - clean the data and Step 3 - build RFM features."""
import pandas as pd
from .errors import AnalysisError
from .validation import parse_dates

MIN_CUSTOMERS = 4  # k=4 needs at least 4 customers


def clean(df: pd.DataFrame) -> pd.DataFrame:
    """Keeps valid sales only: known customer, not a cancellation, positive quantity and price."""
    d = df.copy(deep=False)
    d["InvoiceDate"] = parse_dates(d["InvoiceDate"])
    d["Quantity"] = pd.to_numeric(d["Quantity"], errors="coerce")
    d["UnitPrice"] = pd.to_numeric(d["UnitPrice"], errors="coerce")
    d["InvoiceNo"] = d["InvoiceNo"].astype(str).str.strip()
    d["CustomerID"] = (d["CustomerID"].astype("string").str.strip().str.replace(r"\.0$", "", regex=True))

    d = d.dropna(subset=["InvoiceDate", "Quantity", "UnitPrice", "CustomerID"])
    d = d[d["CustomerID"] != ""]
    d = d[~d["InvoiceNo"].str.upper().str.startswith("C")]      # cancellations
    d = d[(d["Quantity"] > 0) & (d["UnitPrice"] > 0)]
    d = d.drop_duplicates()
    d["Revenue"] = d["Quantity"] * d["UnitPrice"]
    return d.reset_index(drop=True)


def reporting_window(d: pd.DataFrame) -> dict:
    """Reporting period = the last 12 calendar months, ending in the month of the latest order (e.g. Dec 2024 - Nov 2025).
    The 12 months before it are used only for KPI comparison."""
    ref = d["InvoiceDate"].max().normalize()
    first = d["InvoiceDate"].min().normalize()
    start = ref.to_period("M").start_time - pd.DateOffset(months=11)
    if first > start:
        start = first
    prior_start = start - pd.DateOffset(years=1)
    prior_end = start - pd.Timedelta(days=1)
    has_prior = first <= prior_start      # only compare against a full prior year
    return {"reference_date": ref, "start": start, "prior_start": prior_start if has_prior else None,
            "prior_end": prior_end if has_prior else None}


def build_rfm(d: pd.DataFrame, ref_date: pd.Timestamp) -> pd.DataFrame:
    g = d.groupby("CustomerID")
    rfm = pd.DataFrame({
        "Recency": (ref_date - g["InvoiceDate"].max().dt.normalize()).dt.days,
        "Frequency": g["InvoiceNo"].nunique(),
        "Monetary": g["Revenue"].sum(),
    })
    rfm.index.name = "CustomerID"
    return rfm


def ensure_enough_customers(rfm: pd.DataFrame) -> None:
    """Checked in the clustering step (that is where the UI shows this failure)."""
    if len(rfm) < MIN_CUSTOMERS:
        raise AnalysisError(
            "KMEANS_INSUFFICIENT_SAMPLES",
            f"Only {len(rfm)} eligible customers after cleaning; k=4 requires at least 4.",
            ["Export a longer sales period to include more customers.",
             "Check that each sale has a valid CustomerID and positive Quantity and UnitPrice.",
             "Upload the updated CSV with at least four unique eligible customers, then try again."],
        )
