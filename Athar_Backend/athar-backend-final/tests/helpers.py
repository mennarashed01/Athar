import numpy as np
import pandas as pd

HEADER = "InvoiceNo,InvoiceDate,Quantity,UnitPrice,CustomerID\n"


def make_csv(n_customers=200, days=400, seed=0, with_prior=False) -> bytes:
    rng = np.random.default_rng(seed)
    rows = []
    for c in range(n_customers):
        for k in range(int(rng.integers(1, 8))):
            day = pd.Timestamp("2025-11-30") - pd.Timedelta(days=int(rng.integers(0, days)))
            rows.append(f"{c}-{k},{day:%Y-%m-%d %H:%M},{int(rng.integers(1, 5))},{round(float(rng.uniform(10, 200)), 2)},{c}")
    if with_prior:   # an order on the very first day of the prior year, so KPI comparisons have a baseline
        rows.append("p-1,2023-12-01 09:00,1,50,0")
    return (HEADER + "\n".join(rows) + "\n").encode()
