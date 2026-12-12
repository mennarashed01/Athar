# Athar — Customer Behavior Discovery & Segmentation

> **Understand. Segment. Grow.**  
> Turn raw invoice-level sales data into RFM metrics, K-Means customer segments, plain-language insights, and actionable recommendations.

---

## Overview

**Athar** is a full-stack customer intelligence platform composed of an **Angular 22** single-page application and a **FastAPI** backend backed by **PostgreSQL (Neon)** and a trained **scikit-learn** clustering pipeline.

- **Live Web App (Frontend)**: https://athar-frontend-o73o.onrender.com
- **Live Backend API**: https://athar-api-new.onrender.com
- **Interactive Swagger Docs**: https://athar-api-new.onrender.com/docs

---

## Key Features

- **Authentication & Isolated Workspaces**: JWT-based sign up, log in, password reset/change, profile management, and "sign out other devices" token rotation. Every newly registered account starts in its own isolated workspace (`Workspace #<id>`).
- **CSV & Excel Upload with Server Validation**: Accepts UTF-8 `.csv` as well as Excel workbooks (`.xlsx`, `.xls`, `.xlsm`, `.xlsb`, `.ods`, converted to CSV before upload), up to 50 MB, checking required columns (`InvoiceNo`, `InvoiceDate`, `Quantity`, `UnitPrice`, `CustomerID`), dates, and numeric fields.
- **Background ML Pipeline**: Asynchronous server-side processing with live step-by-step progress polling:
  1. Read & validate CSV
  2. Clean data (remove cancellations, missing customer IDs, non-positive quantities/prices, exact duplicates)
  3. Compute per-customer **Recency**, **Frequency**, and **Monetary** (RFM) scores
  4. Segment customers using a trained `log1p → StandardScaler → KMeans(k=4)` pipeline (**Champions**, **Loyal**, **At Risk**, **Lost**) and compare silhouette scores against Agglomerative clustering
  5. Generate segment profiles, KPIs, insights, and recommendations
- **Interactive Dashboards**:
  - **Business Overview**: Revenue, Customers, Orders, AOV with period-over-period comparisons, monthly revenue area chart, customer & revenue share, RFM medians, and key insights.
  - **Customer Analysis (RFM)**: Median Recency, Frequency, and Monetary cards with distribution histograms and plain-language takeaways.
  - **Segment Profiles & Search**: Per-segment cards, detail modals, performance comparison table, and instant segment search.
  - **Business Recommendations**: Accept/dismiss action queue, implementation plans, plan-reviewed tracking, and model comparison.
  - **Notifications, Settings & Exports**: In-app notifications, Light/Dark/Auto theme, timezone & date-format preferences, security session controls, support/feedback submission, and CSV/JSON exports.

---

## Repository Structure

```text
Athar/
├── Athar_Frontend/     # Angular 22 web application
│   └── README.md
└── Athar_Backend/      # FastAPI REST API, ML pipeline, PostgreSQL models & tests
    └── README.md
```

---

## Quick Start

### 1. Backend (`Athar_Backend`)

Requires Python 3.12+.

```bash
cd Athar_Backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload
```

- Local API: `http://localhost:8000`
- Swagger UI: `http://localhost:8000/docs`
- Tests: `pytest` (70 automated tests)

See [Athar_Backend/README.md](Athar_Backend/README.md) for environment variables, deployment, and ML pipeline details.

### 2. Frontend (`Athar_Frontend`)

Requires Node.js 22+.

```bash
cd Athar_Frontend
npm install
npm start
```

- Local App: `http://localhost:4200`
- Production Build: `npm run build` (`dist/athar`)

By default, the frontend connects to the deployed API at `https://athar-api-new.onrender.com` (configured in `Athar_Frontend/src/app/core/api.config.ts`). See [Athar_Frontend/README.md](Athar_Frontend/README.md) for details.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Angular 22 (standalone components, signals, `HttpClient`), TypeScript, SheetJS (`xlsx`) |
| **Backend** | FastAPI, SQLAlchemy, Pydantic, PyJWT, bcrypt, Uvicorn |
| **ML / Data** | pandas, numpy, scikit-learn `1.8.0`, joblib |
| **Database & Hosting** | PostgreSQL (Neon), Render (API), SQLite for local dev/testing |
