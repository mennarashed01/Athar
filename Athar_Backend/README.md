# Athar API — Customer Behavior Discovery & Segmentation

FastAPI backend for the Athar dashboard: upload a sales CSV → validate & clean → RFM features → saved K-Means (`k=4`) model → segments, KPIs, insights, recommendations, and exports.

- **Live Deployment**: https://athar-api-new.onrender.com
- **Interactive Swagger Docs**: https://athar-api-new.onrender.com/docs

## Run it locally

```bash
python -m venv .venv
.venv\Scripts\activate            # Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open **http://localhost:8000/docs** (Swagger). Tables are created automatically on first start (SQLite file in `data/`).  
Optional settings: copy `.env.example` to `.env` (`SECRET_KEY`, `DATABASE_URL`, `CORS_ORIGINS`, `DEBUG`, `DEMO_ENABLED`). Default database: SQLite file `data/athar.db`; PostgreSQL (e.g. Neon) works via `DATABASE_URL`.

| Command | What it does |
|---|---|
| `pytest` | 70 automated tests (SQLite by default; set `DATABASE_URL` to run them on Postgres) |
| `python scripts/smoke_test.py http://localhost:8000` | End-to-end check against a running server |
| `python scripts/generate_sample.py 2000 > data/sample.csv` | Generate a realistic test CSV |
| `python scripts/make_postman.py` | Rebuilds `postman/` from the real routes |
| `docker compose up --build` | Run in Docker |

> **Keep `scikit-learn==1.8.0`.** The `.pkl` model was trained with it; other versions can give warnings or different results.

## Project layout

```text
app/
  main.py            app, CORS, error format, startup
  models.py          database tables
  schemas.py         request / response shapes
  security.py        passwords (bcrypt), JWT helpers
  deps.py            current user & demo write protection
  routers/           endpoint modules (auth, users, app_context, data, analysis, dashboard,
                     customer_analysis, segments, recommendations, notifications, settings,
                     security, export, help, demo)
  services/          runner (background analysis), insights, recommendations, notifications, preferences, results
  ml/                validation -> cleaning -> RFM -> model -> overview (+ customer_clustering_pipeline.pkl)
  demo.py            fictional sample data for "Explore sample workspace"
tests/  scripts/  postman/  docs/FRONTEND_INTEGRATION.md
```

## How the analysis works

1. **Validate** the CSV (`POST /api/data/validate`): UTF-8 `.csv` up to 50 MB, required columns `InvoiceNo`, `InvoiceDate`, `Quantity`, `UnitPrice`, `CustomerID`, valid dates and numbers.
2. **Clean**: drop cancellations (`C…`), missing customers, zero/negative quantity or price, and exact duplicates. `Revenue = Quantity × UnitPrice`.
3. **Period**: the last 12 calendar months of data; the 12 months before are used for KPI comparison (`change_pct`).
4. **RFM** per customer: Recency (days since last order), Frequency (distinct invoices), Monetary (total revenue).
5. **Model**: saved pipeline `log1p → StandardScaler → KMeans(k=4)` predicts segments (`Champions`, `Loyal`, `At Risk`, `Lost`).
6. **Evaluate**: Silhouette score for K-Means vs Agglomerative (re-fitted on a sample of up to 2,000 customers) → shown in "Model choice".
7. **Serve**: results, customer segments, notifications, and recommendation queues are persisted in the database.

## Good to know

- **Isolated User Workspaces**: Each newly registered account gets its own isolated workspace (`Workspace #<id>`) and starts with an empty dashboard (`has_data: false`) until a dataset is uploaded and analyzed. The optional sample workspace (`Athar demo`) is shared and read-only.
- **Currency & Scale**: Money values use `EGP`. The model was trained on a dataset with a specific spend scale; very different scales shift the segment mix.
- **Email & Campaigns**: Emails are never sent (`dev_reset_token` is returned only when `DEBUG=true`); accepting/reviewing recommendations never dispatches external campaigns.
- **Uploads**: Uploaded CSVs are stored in `UPLOAD_DIR` (`data/uploads` by default). On ephemeral hosting restarts, local files may be cleared while analysis results remain in PostgreSQL.

Deploy guide (Render + Neon): see **docs/DEPLOY.md**.  
Frontend integration contract: see **docs/FRONTEND_INTEGRATION.md**. Postman: import both files in `postman/`.
