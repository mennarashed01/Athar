# Athar API — Frontend integration guide

Base URL (local): `http://localhost:8000` · Interactive docs: `/docs` · All routes start with `/api`.

## 1. Rules that apply everywhere
| Topic | Rule |
|---|---|
| **Auth** | Send `Authorization: Bearer <access_token>` on every call except: signup, login, forgot/reset password, `/api/demo/start`, `/api/data/template`, `/api/help`, `/api/health`. A `401` means "go to Log in". |
| **Errors** | `4xx` → `{"detail": "message to show"}`. Form errors (`422`) → `{"detail": "first message", "errors": [{"field": "email", "message": "Enter a valid email address, like name@example.com."}]}` — show each `message` under its `field`. |
| **Empty states** | Pages return `{"has_data": false}` until the first analysis finishes → show the "No analysis yet" screen. |
| **Nulls** | `change_pct: null`, `period_label: null` → show "—" / "No reporting period yet". |
| **Dates** | Timestamps are ISO-8601 **UTC** (`2025-12-01T10:30:00+00:00`). Convert with the user's `settings.appearance.time_zone`. Calendar dates are `YYYY-MM-DD`. |
| **Money** | Plain numbers in `currency` (EGP). The monthly chart is EGP **millions** → divide by 1,000,000 in the UI. |
| **Percentages** | `share` = exact (1 decimal). `share_label` = whole number, all labels add to exactly 100 → use it for donut labels. |
| **Segment order** | Always `Champions, Loyal, At Risk, Lost`. Slugs: `champions`, `loyal`, `at-risk`, `lost`. |
| **Logout** | No endpoint: delete the stored token. |

## 2. Screen → endpoint
| Screen / action | Endpoint |
|---|---|
| Landing → **Explore sample workspace** | `POST /api/demo/start` → token (read-only workspace, fictional data) |
| **Sign up** | `POST /api/auth/signup` `{full_name, email, password (8+), role}` → `{access_token, user}` |
| **Log in** ("Sign in as", Remember me) | `POST /api/auth/login` `{email, password, role?, remember_me}` |
| Forgot / reset password | `POST /api/auth/forgot-password` `{email}` · `POST /api/auth/reset-password` `{token, new_password (12+), confirm_password}` (in dev the token is returned as `dev_reset_token`) |
| **Top bar + sidebar** (avatar initial, period chip, bell badge, "search unavailable", running banner) | `GET /api/app/context` (call after login and after each analysis) |
| Header search / "Search results" / "No matching segments" | `GET /api/segments/search?q=` → `results[]` or `empty_message` + `hint` |
| **Business overview** | `GET /api/dashboard/overview` (everything on the page) |
| "Chart & KPI info" dialog | `GET /api/dashboard/info` |
| "Reporting period" dialog | `overview.period` (+ link to dataset details) |
| **Customer analysis** (RFM) | `GET /api/customer-analysis` |
| **Segment profiles** (cards, table, donut) | `GET /api/segments` |
| Segment dialog (Champions / Loyal / At Risk / Lost) | `GET /api/segments/{slug}` → `action.recommendation_id` for the button |
| **Recommendations** list / filter | `GET /api/recommendations[?status=new\|accepted\|dismissed]` |
| Accept / Dismiss / Undo | `PATCH /api/recommendations/{id}` `{status: "accepted"\|"dismissed"\|"new"}` |
| Plan dialog · "Mark plan reviewed" | `GET /api/recommendations/{id}` · `POST /api/recommendations/{id}/plan-reviewed` (returns the "Plan reviewed" text) |
| **Data upload** step 1 (template preview) | `GET /api/data/template` |
| Step 2 **Validate** | `POST /api/data/validate` (multipart field `file`) → `passed`, `issues[]` (blocked → "Upload corrected file") |
| Step 3 **Analyse** | `POST /api/analysis/run` `{upload_id}` then poll `GET /api/analysis/status` every ~1 s |
| Step 4 "Analysis complete" | `GET /api/analysis/result` |
| "Analysis failed at the clustering step" | `status.run.failure_title`, `failure_summary`, `error.hints[]`, `steps[]` |
| **Notifications** page (tabs, Mark all as read) | `GET /api/notifications?filter=all\|unread` · `POST /api/notifications/read-all` · `POST /api/notifications/{id}/read` |
| **My profile** / Settings → Profile | `GET /api/users/me` · `PATCH /api/users/me` `{full_name, email, job_title, about}` (workspace is read-only) |
| Settings → **Appearance** and **Notifications** | `GET /api/settings` · `PATCH /api/settings` (send only what changed) |
| Settings → **Security** | `GET /api/security` · `POST /api/auth/change-password` · `POST /api/security/sign-out-others` |
| Settings → **Data settings** (dataset card) | `GET /api/data/current` |
| Dataset details · Re-run analysis | `GET /api/data/details` · `POST /api/analysis/rerun` |
| Export: Preview CSV / Export CSV | `GET /api/export/segments/preview` · `GET /api/export/segments.csv` |
| Export: Preview JSON / Export JSON | `GET /api/export/preferences/preview` · `GET /api/export/preferences.json` |
| Reset preferences | `POST /api/settings/reset` |
| Settings → **Help & Support** | `GET /api/help` · `POST /api/help/feedback` `{kind: "support"\|"feedback", message}` |

## 3. Things that are easy to get wrong
1. **Upload flow:** `validate` returns an `upload_id`. Keep it, then call `run` with it. A blocked file (`passed: false`) cannot be run.
2. **Progress page:** while `run.status == "running"` keep polling. `run.progress` is 0–100, `run.steps[]` gives each row (`complete | running | queued | failed`) with `duration_s` / `elapsed_s`. Stop when status is `completed` or `failed`. A failed run keeps the **previous results** — the dashboard still works.
3. **"Analysis running in the background" banner:** use `context.analysis_banner` (`label`, `progress`, `showing_last_results`).
4. **Sign out other devices:** the response contains a **new `access_token`** — replace the stored one immediately, the old one stops working.
5. **Sample workspace** is read-only: upload / re-run / edit-profile return `403` with a clear message.
6. **Notifications links:** `link` is a route name (`/customer-analysis`, `/recommendations`, `/business-overview`); `cta_label` is the button text.
7. **Numbers in the Figma are samples.** The API returns what the data really says (e.g. Lost customers average ~1–2 orders, not 4.4).
