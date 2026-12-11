# Athar API — Customer Behavior Discovery & Segmentation

FastAPI backend for the Athar dashboard: upload a sales CSV → RFM features → saved K-Means model → segments, KPIs, recommendations.

## Run it
```bash
python -m venv .venv
.venv\Scripts\activate            # Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```
Open **http://localhost:8000/docs** (Swagger). Tables are created automatically on first start (SQLite file in `data/`).
Optional settings: copy `.env.example` to `.env` (`SECRET_KEY`, `DATABASE_URL`, `CORS_ORIGINS`, `DEBUG`, `DEMO_ENABLED`). Default database: SQLite file `data/athar.db`; any Postgres works via `DATABASE_URL`.

| Command | What it does |
|---|---|
| `pytest` | 70 automated tests (SQLite by default; set `DATABASE_URL` to run them on Postgres) |
| `python scripts/smoke_test.py http://localhost:8000` | end-to-end check against a running server (what the frontend does) |
| `python scripts/generate_sample.py 2000 > data/sample.csv` | realistic test CSV |
| `python scripts/make_postman.py` | rebuilds `postman/` from the real routes |
| `docker compose up --build` | run in Docker (not tested by the author) |

> **Keep `scikit-learn==1.8.0`.** The `.pkl` model was trained with it; other versions can give warnings or different results.

## Project layout
```
app/
  main.py            app, CORS, error format, startup
  models.py          database tables
  schemas.py         request / response shapes
  security.py deps.py   passwords (bcrypt), JWT, current user
  routers/           one file per screen group (auth, data, analysis, dashboard, segments, recommendations, ...)
  services/          runner (background analysis), insights (plain-language text), recommendations, notifications, preferences
  ml/                validation -> cleaning -> RFM -> model -> overview  (+ customer_clustering_pipeline.pkl)
  demo.py            fictional sample data for "Explore sample workspace"
tests/  scripts/  postman/  docs/FRONTEND_INTEGRATION.md
```

## How the analysis works (for the presentation)
1. **Validate** the CSV: required columns `InvoiceNo, InvoiceDate, Quantity, UnitPrice, CustomerID`, valid dates and numbers.
2. **Clean**: drop cancellations (`C…`), missing customers, zero/negative quantity or price, duplicates. Revenue = Quantity × UnitPrice.
3. **Period**: the last 12 calendar months of data; the 12 months before are used only for KPI comparison.
4. **RFM** per customer: Recency (days since last order), Frequency (distinct invoices), Monetary (total revenue).
5. **Model**: saved pipeline `log1p → StandardScaler → KMeans(k=4)` predicts the segment; names come from the pickle (`Champions, Loyal, At Risk, Lost`).
6. **Evaluate**: Silhouette score for K-Means vs Agglomerative (re-fitted on the same data) → "Model choice".
7. **Serve**: results are stored; dashboard, segments, recommendations and exports read them.

## Good to know
- Everyone in the same workspace sees the same dataset ("one source of truth"). The sample workspace is shared and read-only.
- The model was trained on a dataset with a specific money scale; very different scales shift the segment mix.
- Emails are never sent (reset links are returned as `dev_reset_token` when `DEBUG=true`); no campaigns are ever sent.
- Uploaded files stay in `data/uploads` (no clean-up job).

Deploy for free (Render + Neon): see **docs/DEPLOY.md**.

Frontend team: read **docs/FRONTEND_INTEGRATION.md**. Postman: import both files in `postman/`.
