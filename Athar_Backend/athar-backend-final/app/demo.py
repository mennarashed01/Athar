"""Fictional Egyptian retail data (24 months), calibrated to the saved model so all four segments appear.
Used by the 'Explore sample workspace' button and by scripts/generate_sample.py."""
import numpy as np
import pandas as pd

# (share, recency days range, orders range, avg order value) - centres taken from the pkl model
TYPES = [(0.16, (0, 20), (8, 15), 370), (0.27, (20, 100), (3, 6), 300), (0.21, (5, 40), (1, 3), 200), (0.36, (100, 330), (1, 3), 200)]
END = pd.Timestamp("2025-11-30")


def make_sample_df(n_customers: int = 1500, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows, counter = [], [100000]

    def add_order(cid, ts, value):
        counter[0] += 1
        n_lines = int(rng.integers(1, 5))
        for v in rng.dirichlet(np.ones(n_lines)) * value:
            price = round(float(rng.uniform(15, 120)), 2)
            rows.append((counter[0], f"SKU{rng.integers(100, 400)}", "Item", max(1, round(v / price)), price,
                         ts.strftime("%Y-%m-%d %H:%M"), cid, "Egypt"))

    for i in range(n_customers):
        cid = 10000 + i
        _, rec, orders, aov = TYPES[rng.choice(4, p=[t[0] for t in TYPES])]
        last = END - pd.Timedelta(days=int(rng.integers(*rec)))
        k = int(rng.integers(orders[0], orders[1] + 1))
        for d in (np.sort(rng.integers(0, 330, size=k - 1)) if k > 1 else []):
            add_order(cid, last - pd.Timedelta(days=int(d), hours=int(rng.integers(0, 10))), aov * rng.lognormal(0, 0.3))
        add_order(cid, last.replace(hour=14), aov * rng.lognormal(0, 0.3))
        if rng.random() < 0.6:       # prior-year activity so KPI comparisons have a baseline
            for _ in range(int(rng.integers(1, 4))):
                ts = pd.Timestamp("2023-12-01") + pd.Timedelta(days=int(rng.integers(0, 365)), hours=int(rng.integers(8, 20)))
                add_order(cid, ts, aov * rng.lognormal(0, 0.3) * 0.9)
    add_order(10000, pd.Timestamp("2023-12-01 09:00"), 200)      # data starts on the first day of the prior period

    df = pd.DataFrame(rows, columns=["InvoiceNo", "StockCode", "Description", "Quantity", "UnitPrice", "InvoiceDate", "CustomerID", "Country"])
    df["InvoiceNo"] = df["InvoiceNo"].astype(str)
    df["CustomerID"] = df["CustomerID"].astype(float)
    ix = df.sample(frac=0.02, random_state=1).index                                   # cancellations
    df.loc[ix, "InvoiceNo"] = "C" + df.loc[ix, "InvoiceNo"]
    df.loc[df.sample(frac=0.03, random_state=2).index, "CustomerID"] = np.nan         # missing customers
    df.loc[df.sample(frac=0.01, random_state=3).index, "Quantity"] = -2               # returns
    return df
