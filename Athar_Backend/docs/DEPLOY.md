# Deploying Athar for free (Render + Neon)

**Why two services:** the free web host wipes local files on every restart/sleep, so the database must live elsewhere.

| Part | Service | Free-tier facts (checked Dec 2026 — they change, re-check) |
|---|---|---|
| API | Render **Web Service** (Docker) | 512 MB RAM · sleeps after 15 min without traffic (~1 min to wake) · local files lost on restart |
| Database | **Neon** Postgres | no time limit · 1 GB · sleeps after 5 min idle, wakes in ~a second · no credit card |

## Steps
1. **Neon**: create a project → copy the *connection string* (`postgresql://user:pass@ep-xxxx.neon.tech/neondb?sslmode=require`).
2. **GitHub**: push this folder (`git init`, `git add .`, `git commit`, create a repo, `git push`). `.env` and `data/*.db` are already in `.gitignore`.
3. **Render**: New + → **Blueprint** → choose the repo (it reads `render.yaml`). When asked, set
   - `DATABASE_URL` = the Neon connection string
   - `CORS_ORIGINS` = your frontend address, exactly (e.g. `https://athar.vercel.app`; several → comma separated)
   (`SECRET_KEY` is generated automatically; `DEBUG` is `false`.)
4. Open `https://<your-service>.onrender.com/api/health` → `{"status":"ok"}`, then `/docs`.
5. Give the frontend team that URL as their API base URL.

## Before a demo
- Open `/api/health` ~2 minutes earlier so the server is awake (first call after sleep is slow).
- Click "Explore sample workspace" once to build the sample data (a few seconds).

## What to expect on the free tier
- Analysis results, users and settings are in Neon → they **survive** restarts.
- Uploaded CSV files are on the server's local disk → they are **lost** on restart. Everything keeps working, but "Re-run analysis" answers `410: upload the CSV again`.
- Free Render Postgres expires after 30 days — that is why Neon is used instead.
- With `DEBUG=false` the password-reset token is not returned (no email is sent), so the reset flow cannot be completed in production.
