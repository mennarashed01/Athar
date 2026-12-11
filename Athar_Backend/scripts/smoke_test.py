"""End-to-end check against a RUNNING server (what the frontend will do). Usage:
    uvicorn app.main:app --port 8000          (in another terminal)
    python scripts/smoke_test.py http://localhost:8000"""
import sys
import tempfile
import time
import uuid
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.demo import make_sample_df  # noqa: E402

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
c = httpx.Client(base_url=BASE, timeout=120)
results = []


def check(name, resp, ok=(200, 201, 202), expect=None):
    good = resp.status_code in ok and (expect is None or expect(resp.json()))
    results.append((good, name, resp.status_code))
    return resp.json() if resp.headers.get("content-type", "").startswith("application/json") else resp.text


def main():
    check("health", c.get("/api/health"))
    email = f"smoke-{uuid.uuid4().hex[:6]}@example.com"
    auth = check("signup", c.post("/api/auth/signup", json={"full_name": "Smoke Test", "email": email, "password": "Password123", "role": "data_analyst"}))
    h = {"Authorization": f"Bearer {auth['access_token']}"}
    check("login", c.post("/api/auth/login", json={"email": email, "password": "Password123", "role": "data_analyst"}))
    check("bad login -> 401", c.post("/api/auth/login", json={"email": email, "password": "wrong-password"}), ok=(401,))
    check("me", c.get("/api/users/me", headers=h))
    check("context (no data yet)", c.get("/api/app/context", headers=h), expect=lambda j: j["has_data"] is False)
    check("dashboard empty state", c.get("/api/dashboard/overview", headers=h), expect=lambda j: j["has_data"] is False)
    check("template", c.get("/api/data/template"))

    csv_path = Path(tempfile.gettempdir()) / "athar_smoke.csv"
    make_sample_df(800).to_csv(csv_path, index=False)
    with open(csv_path, "rb") as f:
        up = check("upload + validate", c.post("/api/data/validate", headers=h, files={"file": ("nile_retail_2025.csv", f, "text/csv")}),
                   expect=lambda j: j["passed"])
    check("run analysis", c.post("/api/analysis/run", headers=h, json={"upload_id": up["upload_id"]}))
    seen = set()
    for _ in range(120):
        run = c.get("/api/analysis/status", headers=h).json()["run"]
        seen.add(run["progress"])
        if run["status"] != "running":
            break
        time.sleep(0.5)
    results.append((run["status"] == "completed", f"analysis finished (progress seen: {sorted(seen)})", 200))

    for name, url in [("analysis result", "/api/analysis/result"), ("current dataset", "/api/data/current"), ("dataset details", "/api/data/details"),
                      ("dashboard", "/api/dashboard/overview"), ("dashboard info", "/api/dashboard/info"), ("customer analysis", "/api/customer-analysis"),
                      ("segments", "/api/segments"), ("segment detail", "/api/segments/lost"), ("segment search", "/api/segments/search?q=win-back"),
                      ("recommendations", "/api/recommendations"), ("notifications", "/api/notifications"), ("unread count", "/api/notifications/unread-count"),
                      ("settings", "/api/settings"), ("security", "/api/security"), ("export preview", "/api/export/segments/preview"),
                      ("export csv", "/api/export/segments.csv"), ("export json", "/api/export/preferences.json"), ("help", "/api/help"),
                      ("context (with data)", "/api/app/context")]:
        check(name, c.get(url, headers=h))
    rec = c.get("/api/recommendations", headers=h).json()["items"][0]["id"]
    check("accept recommendation", c.patch(f"/api/recommendations/{rec}", headers=h, json={"status": "accepted"}), expect=lambda j: j["status"] == "accepted")
    check("plan reviewed", c.post(f"/api/recommendations/{rec}/plan-reviewed", headers=h))
    check("read all notifications", c.post("/api/notifications/read-all", headers=h))
    check("save settings", c.patch("/api/settings", headers=h, json={"appearance": {"theme": "dark"}}))
    check("send feedback", c.post("/api/help/feedback", headers=h, json={"kind": "feedback", "message": "Smoke test feedback"}))
    check("re-run analysis", c.post("/api/analysis/rerun", headers=h))
    time.sleep(0.5)
    for _ in range(120):
        if c.get("/api/analysis/status", headers=h).json()["run"]["status"] != "running":
            break
        time.sleep(0.5)
    check("results kept after re-run", c.get("/api/recommendations", headers=h), expect=lambda j: j["counts"]["accepted"] == 1)
    check("validation error is friendly", c.post("/api/auth/login", json={"email": "menna.example.com", "password": "x"}), ok=(422,),
          expect=lambda j: j["errors"][0]["message"] == "Enter a valid email address, like name@example.com.")
    check("no token -> 401", c.get("/api/users/me"), ok=(401,))

    width = max(len(n) for _, n, _ in results)
    for good, name, code in results:
        print(f"{'PASS' if good else 'FAIL'}  {name.ljust(width)}  {code}")
    failed = [n for g, n, _ in results if not g]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


main()
