"""Builds the Postman collection from the real FastAPI routes, so it can never go out of date.
Usage:  python scripts/make_postman.py            (writes postman/*.json)"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.main import app  # noqa: E402

OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else ROOT / "postman"
PUBLIC = {"/api/health", "/api/auth/signup", "/api/auth/login", "/api/auth/forgot-password", "/api/auth/reset-password",
          "/api/data/template", "/api/help", "/api/demo/start"}
BODIES = {
    ("post", "/api/auth/signup"): {"full_name": "Menna Gamal", "email": "menna@example.com", "password": "Password123", "role": "business_owner"},
    ("post", "/api/auth/login"): {"email": "menna@example.com", "password": "Password123", "role": "business_owner", "remember_me": True},
    ("post", "/api/auth/forgot-password"): {"email": "menna@example.com"},
    ("post", "/api/auth/reset-password"): {"token": "{{reset_token}}", "new_password": "A-very-strong-pass-1", "confirm_password": "A-very-strong-pass-1"},
    ("post", "/api/auth/change-password"): {"current_password": "Password123", "new_password": "A-very-strong-pass-1", "confirm_password": "A-very-strong-pass-1"},
    ("patch", "/api/users/me"): {"full_name": "Menna Gamal", "job_title": "Backend Developer", "about": "Hello from Athar"},
    ("post", "/api/analysis/run"): {"upload_id": "{{upload_id}}"},
    ("patch", "/api/recommendations/{rec_id}"): {"status": "accepted"},
    ("patch", "/api/settings"): {"appearance": {"theme": "dark", "show_tips": False}, "notifications": {"product_news": {"email": True}}},
    ("post", "/api/help/feedback"): {"kind": "feedback", "message": "Please add more chart options."},
}
PATH_VARS = {"rec_id": "{{recommendation_id}}", "notif_id": "{{notification_id}}", "run_id": "{{run_id}}", "slug": "champions"}
SAVE_TOKEN = {"/api/auth/signup", "/api/auth/login", "/api/demo/start", "/api/security/sign-out-others"}
SCRIPTS = {
    "/api/data/validate": 'pm.test("validated", () => pm.response.code === 200);\npm.collectionVariables.set("upload_id", pm.response.json().upload_id);',
    "/api/analysis/run": 'pm.collectionVariables.set("run_id", pm.response.json().id);',
    "/api/auth/forgot-password": 'const t = pm.response.json().dev_reset_token; if (t) pm.collectionVariables.set("reset_token", t);',
    "/api/recommendations": 'const i = pm.response.json().items; if (i && i.length) pm.collectionVariables.set("recommendation_id", i[0].id);',
    "/api/notifications": 'const i = pm.response.json().items; if (i && i.length) pm.collectionVariables.set("notification_id", i[0].id);',
}
TAG_ORDER = ["System", "Sample workspace", "Auth", "Users", "App shell", "Data", "Analysis", "Dashboard", "Customer analysis", "Segments",
             "Recommendations", "Notifications", "Settings", "Security", "Export", "Help & Support"]


def make_request(method: str, path: str, op: dict) -> dict:
    url_path = path
    for name, value in PATH_VARS.items():
        url_path = url_path.replace("{" + name + "}", value)
    query = [{"key": p["name"], "value": str(p.get("schema", {}).get("default", "")), "disabled": True}
             for p in op.get("parameters", []) if p["in"] == "query"]
    req = {"method": method.upper(), "header": [], "url": {"raw": "{{baseUrl}}" + url_path, "host": ["{{baseUrl}}"],
                                                              "path": url_path.strip("/").split("/"), "query": query}}
    if path in PUBLIC:
        req["auth"] = {"type": "noauth"}
    if path == "/api/data/validate":
        req["body"] = {"mode": "formdata", "formdata": [{"key": "file", "type": "file", "src": "sample_sales_2000.csv"}]}
    elif (method, path) in BODIES:
        req["header"].append({"key": "Content-Type", "value": "application/json"})
        req["body"] = {"mode": "raw", "raw": json.dumps(BODIES[(method, path)], indent=2), "options": {"raw": {"language": "json"}}}
    lines = []
    if path in SAVE_TOKEN:
        lines.append('const r = pm.response.json(); if (r.access_token) pm.collectionVariables.set("token", r.access_token);')
    if path in SCRIPTS and (method == "post" or path in ("/api/recommendations", "/api/notifications")):
        lines.append(SCRIPTS[path])
    item = {"name": f"{method.upper()} {path}", "request": req, "response": []}
    if op.get("summary"):
        item["request"]["description"] = op.get("description") or op["summary"]
    if lines:
        item["event"] = [{"listen": "test", "script": {"type": "text/javascript", "exec": lines}}]
    return item


def build() -> tuple[dict, dict, int]:
    spec, folders, count = app.openapi(), {}, 0
    for path, ops in spec["paths"].items():
        for method, op in ops.items():
            tag = (op.get("tags") or ["System"])[0]
            folders.setdefault(tag, []).append(make_request(method, path, op))
            count += 1
    items = [{"name": t, "item": folders[t]} for t in TAG_ORDER if t in folders]
    items += [{"name": t, "item": v} for t, v in folders.items() if t not in TAG_ORDER]
    collection = {
        "info": {"name": "Athar API", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
                 "description": "Customer Behavior Discovery & Segmentation.\nRun in this order: Auth > signup (or Sample workspace > start) -> Data > validate "
                                "(pick a CSV) -> Analysis > run -> Analysis > status (repeat until completed) -> everything else.\n"
                                "The token, upload_id, run_id and ids are saved automatically by the test scripts."},
        "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{token}}", "type": "string"}]},
        "variable": [{"key": k, "value": ""} for k in ("token", "upload_id", "run_id", "recommendation_id", "notification_id", "reset_token")],
        "item": items}
    env = {"name": "Athar - local", "values": [{"key": "baseUrl", "value": "http://localhost:8000", "enabled": True}],
           "_postman_variable_scope": "environment"}
    return collection, env, count


if __name__ == "__main__":
    collection, env, n = build()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "athar.postman_collection.json").write_text(json.dumps(collection, indent=2, ensure_ascii=False), encoding="utf-8")
    (OUT / "athar.local.postman_environment.json").write_text(json.dumps(env, indent=2), encoding="utf-8")
    print(f"{n} requests written to {OUT}")
