# Athar — Frontend (Angular 22)

Angular 22 single-page application for **Athar** (*Customer Behavior Discovery & Segmentation*), fully integrated with the FastAPI backend.

- **Live Web App**: https://athar-frontend-o73o.onrender.com
- **Backend API**: https://athar-api-new.onrender.com

## Requirements

- **Node.js 22+** and **npm**

## Run & Build

```bash
npm install
npm start          # Dev server at http://localhost:4200
npm run build      # Production build in dist/athar
```

Routing uses hash URLs (`withHashLocation()`), so the production build can be hosted on any static file server.

## Backend API Configuration

The API base URL is configured in `src/app/core/api.config.ts`:

```ts
export const API_BASE_URL = 'https://athar-api-new.onrender.com';
```

To point the frontend at a local backend (`http://localhost:8000`) or another deployment, update `API_BASE_URL` in `src/app/core/api.config.ts` and ensure the target origin is allowed in the backend `CORS_ORIGINS` setting.

## Architecture Overview

```text
src/app/
├── core/
│   ├── api.config.ts         # API base URL and HTTP/422 error parser
│   ├── api.types.ts          # TypeScript DTOs matching FastAPI schemas
│   ├── auth.interceptor.ts   # Attaches Bearer JWT & redirects to /login on 401
│   ├── auth.service.ts       # Signup, login, password reset/change, /api/users/me
│   ├── workspace.service.ts  # App context, settings, notifications, recommendations, security, exports, help
│   ├── data.service.ts       # Upload validation, Excel->CSV conversion, analysis polling, dashboard & segment APIs
│   ├── dialogs.service.ts    # Modals powered by backend endpoints
│   ├── guards.ts             # Async authGuard, guestGuard, and analysisGuard
│   ├── models.ts             # Frontend state interfaces
│   ├── format.ts             # Currency, number, percentage, timezone & date formatting
│   ├── content.ts            # Segment theme colors & CSS tokens
│   ├── modal.service.ts      # Modal state management
│   ├── storage.ts            # Token persistence (localStorage / sessionStorage)
│   └── util.ts               # Sample CSV generator & download helpers
├── layout/                   # App shell (sidebar, top search bar, period chip, bell badge, avatar)
├── pages/                    # Landing, Auth, Overview, RFM, Segments, Recommendations, Search, Upload, Settings, Profile, Notifications
└── ui/                       # Reusable SVG charts (Donut, Sparkline, AreaChart), icons, and modal host
```

## Key Integration Details

- **Authentication**: JWT access tokens returned by `/api/auth/login` and `/api/auth/signup` are persisted in `localStorage` (when *Remember me* is checked) or `sessionStorage`. Protected requests receive `Authorization: Bearer <token>` via `authInterceptor`.
- **File Upload (CSV & Excel)**:
  - Accepts `.csv` as well as Excel files (`.xlsx`, `.xls`, `.xlsm`, `.xlsb`, `.ods`), up to **50 MB**.
  - Excel files are lazily converted from their first worksheet to clean UTF-8 CSV (preserving ISO dates and unformatted numbers) via `xlsx` before being sent to `POST /api/data/validate`.
  - All validation, cleaning, RFM scoring, and K-Means clustering execute on the backend (`POST /api/analysis/run` + `GET /api/analysis/status` polling).
- **Dashboard & Settings**: All KPIs, histograms, segment shares, recommendations, notifications, preferences (theme, timezone, date format, default page), security sessions, and CSV/JSON exports are fetched directly from the backend API.
