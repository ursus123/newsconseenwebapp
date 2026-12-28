"""Preflight/apply migration 019 to the configured canonical Supabase database.

Default is read-only. --apply is explicit. Credentials and record contents are
never printed. This script does not replay earlier migrations or convert data.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values
from sqlalchemy import create_engine


ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    backend = dotenv_values(ROOT / "python_layer" / ".env")
    frontend = dotenv_values(ROOT / ".env")
    project_url = backend.get("SUPABASE_URL") or ""
    project_ref = (urlparse(project_url).hostname or "").split(".")[0]
    database_url = backend.get("DATABASE_URL") or ""
    target = urlparse(database_url)
    matches = bool(project_ref) and (
        target.hostname == f"db.{project_ref}.supabase.co" or
        ((target.hostname or "").endswith(".pooler.supabase.com") and
         target.username in {f"postgres.{project_ref}"})
    )
    if not matches or frontend.get("VITE_SUPABASE_URL") != project_url:
        raise RuntimeError("Canonical database identity could not be verified against frontend and backend configuration")
    engine = create_engine(database_url, connect_args={"connect_timeout": 10})
    connection = engine.raw_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT to_regclass('public.operational_units'), to_regclass('public.operational_unit_memberships'), to_regclass('public.operational_unit_relationships')")
        if not all(cursor.fetchone()):
            raise RuntimeError("Migration 004 is required before applying migration 019")
        cursor.execute("SELECT to_regprocedure('public.write_operational_structure(text,uuid,jsonb,uuid)') IS NOT NULL")
        applied = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM public.enterprises")
        before = cursor.fetchone()[0]
        cursor.execute("SELECT count(*) FROM public.operational_units WHERE organization_id IS DISTINCT FROM company_id")
        if cursor.fetchone()[0]:
            raise RuntimeError("Existing unit organization identities require explicit review before migration")
        cursor.execute("SELECT count(*) FROM public.operational_unit_memberships m JOIN public.operational_units u ON u.id=m.operational_unit_id WHERE m.company_id IS DISTINCT FROM u.company_id")
        if cursor.fetchone()[0]:
            raise RuntimeError("Existing cross-tenant memberships require explicit review before migration")
        connection.rollback()
        if args.apply and not applied:
            cursor.execute((ROOT / "src" / "migrations" / "019_operational_structure_adoption.sql").read_text(encoding="utf-8"))
            connection.commit()
        cursor.execute("SELECT count(*) FROM public.enterprises")
        after = cursor.fetchone()[0]
        if before != after:
            raise RuntimeError("Enterprise count changed concurrently; review environment evidence")
        print(json.dumps({"canonical_target_verified": True, "mode": "apply" if args.apply else "preflight",
                          "migration_previously_applied": applied,
                          "migration_applied": bool(applied or args.apply), "enterprise_count_preserved": True}))
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
        engine.dispose()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Avoid printing driver exceptions which may contain connection details.
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__,
                          "message": str(exc) if isinstance(exc, RuntimeError) else "Database migration failed; transaction rolled back."}))
        raise SystemExit(1)
