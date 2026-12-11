"""Step 1 - read the CSV and check it. Messages mirror the Figma screens (Data upload > Check your CSV)."""
import pandas as pd

REQUIRED = ["InvoiceNo", "InvoiceDate", "Quantity", "UnitPrice", "CustomerID"]
OPTIONAL = ["StockCode", "Description", "Country"]
MAX_ISSUES_ROWS = 5


def _issue(code: str, message: str, hint: str, rows: int | None = None) -> dict:
    return {"code": code, "message": message, "hint": hint, "blocks_run": True, "affected_rows": rows}


def read_csv(path_or_buffer) -> tuple[pd.DataFrame | None, list[dict]]:
    """Returns (dataframe, issues). If the file cannot be read at all, dataframe is None."""
    # Only load what the analysis needs (saves memory). StockCode is kept so that two different products with the same
    # quantity and price on one invoice are not mistaken for duplicate rows.
    needed = {c.lower() for c in REQUIRED} | {"stockcode"}
    try:
        df = pd.read_csv(path_or_buffer, dtype=str, keep_default_na=True, encoding="utf-8",
                         usecols=lambda c: str(c).strip().lower() in needed)
    except UnicodeDecodeError:
        return None, [_issue("NOT_UTF8", "File is not UTF-8 encoded", "Save the file as CSV UTF-8 and upload it again.")]
    except pd.errors.EmptyDataError:
        return None, [_issue("EMPTY_FILE", "The file is empty", "Upload a CSV with a header row and at least one sale.")]
    except pd.errors.ParserError:
        return None, [_issue("NOT_CSV", "The file could not be read as CSV", "Check that it is a comma-separated CSV file.")]
    df.columns = [str(c).strip() for c in df.columns]
    return df, []


def normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Accept 'customerid' / 'CUSTOMERID' too: map case-insensitively to the canonical names."""
    canonical = {c.lower(): c for c in REQUIRED + OPTIONAL}
    return df.rename(columns={c: canonical[c.lower()] for c in df.columns if c.lower() in canonical})


def parse_dates(series: pd.Series) -> pd.Series:
    return pd.to_datetime(series, errors="coerce", format="mixed")


def validate(df: pd.DataFrame) -> list[dict]:
    issues: list[dict] = []
    for col in REQUIRED:
        if col not in df.columns:
            hints = {
                "CustomerID": "Add a CustomerID column and use a valid ID, such as 17850.",
                "InvoiceNo": "Add an InvoiceNo column with one invoice number per order, such as 536365.",
                "InvoiceDate": "Add an InvoiceDate column, such as 2010-12-01 08:26.",
                "Quantity": "Add a Quantity column with whole numbers, such as 6.",
                "UnitPrice": "Add a UnitPrice column with decimal numbers, such as 2.55.",
            }
            issues.append(_issue("MISSING_COLUMN", f"Missing required column: {col}", hints[col]))
    if issues:
        return issues  # no point checking values of columns that are not there

    if len(df) == 0:
        return [_issue("EMPTY_FILE", "The file has no rows", "Upload a CSV with at least one sale.")]

    bad_dates = int(parse_dates(df["InvoiceDate"]).isna().sum())
    if bad_dates:
        issues.append(_issue("INVALID_DATES", "Invalid dates in InvoiceDate",
                             "Use a valid date and time, such as 2010-12-01 08:26.", bad_dates))

    for col, example in (("UnitPrice", "2.55"), ("Quantity", "6")):
        bad = int(pd.to_numeric(df[col], errors="coerce").isna().sum())
        if bad:
            what = "a decimal number" if col == "UnitPrice" else "a whole number"
            issues.append(_issue(f"NON_NUMERIC_{col.upper()}", f"Non-numeric values in {col}",
                                 f"Use {what} without a currency symbol, such as {example}.", bad))
    return issues
