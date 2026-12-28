"""Read-only live acceptance with synthetic accounts; no tokens in output."""
import json
import os
from pathlib import Path

import requests
from dotenv import dotenv_values

from run_staging_acceptance import ACCOUNTS, PASSWORD


def main():
    root = Path(__file__).resolve().parents[2]
    env = dotenv_values(root / ".env")
    api = os.getenv("STRUCTURE_API_URL", "http://127.0.0.1:8001")
    supabase = env["VITE_SUPABASE_URL"].rstrip("/")
    key = env["VITE_SUPABASE_ANON_KEY"]
    report = {"environment": "local-api/shared-staging-data", "checks": []}
    origin = "http://127.0.0.1:5173"
    preflight = requests.options(f"{api}/tenant-context/operational-structure/units", headers={
        "Origin": origin, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type"}, timeout=20)
    assert preflight.status_code == 200 and preflight.headers.get("access-control-allow-origin") == origin
    report["checks"].append({"check": "local_browser.authenticated_preflight", "passed": True})
    tokens = {}
    for role in ("administrator", "manager"):
        response = requests.post(f"{supabase}/auth/v1/token?grant_type=password", headers={"apikey": key},
                                 json={"email": ACCOUNTS[role], "password": PASSWORD}, timeout=20)
        response.raise_for_status()
        tokens[role] = response.json()["access_token"]
        profile = requests.get(f"{supabase}/rest/v1/user_profiles", headers={"apikey": key, "Authorization": f"Bearer {tokens[role]}"},
                               params={"select": "company_id", "id": f"eq.{response.json()['user']['id']}"}, timeout=20)
        profile.raise_for_status()
        tenant = profile.json()[0]["company_id"]
        headers = {"Authorization": f"Bearer {tokens[role]}", "Origin": origin}
        structure = requests.get(f"{api}/tenant-context/operational-structure", params={"company_id": tenant}, headers=headers, timeout=30)
        structure.raise_for_status()
        assert structure.headers.get("access-control-allow-origin") == origin
        data = structure.json()
        assert data["contract"] == "operational-structure.v1"
        assert data["can_manage"] == (role == "administrator")
        report["checks"].append({"check": f"{role}.structure_read", "passed": True})
        if role == "manager":
            # Must be denied before any write; this never creates a test unit.
            denied = requests.post(f"{api}/tenant-context/operational-structure/units", headers=headers,
                                   json={"company_id": tenant, "unit_name": "must-not-be-created", "unit_type": "department"}, timeout=20)
            assert denied.status_code == 403
            report["checks"].append({"check": "manager.structure_write_denied", "passed": True})
        foreign = requests.get(f"{api}/tenant-context/operational-structure", params={"company_id": "not-this-tenant"}, headers=headers, timeout=20)
        assert foreign.status_code == 403
        report["checks"].append({"check": f"{role}.cross_tenant_denied", "passed": True})
    anonymous = requests.get(f"{api}/tenant-context/operational-structure", params={"company_id": "not-this-tenant"}, timeout=20)
    assert anonymous.status_code == 401
    report["checks"].append({"check": "anonymous.denied", "passed": True})
    print(json.dumps(report))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}))
        raise SystemExit(1)
