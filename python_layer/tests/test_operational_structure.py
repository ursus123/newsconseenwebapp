from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from fastapi import FastAPI

from tenant_context import structure_routes as routes
from tenant_context.entity_registry import definition_for
from tenant_context.models import TenantContext
from tenant_context.structure_contract import validate_enterprise, validate_unit_parent, validate_record_unit
from tenant_context.writable_registry import sanitize_create_payload, sanitize_update_payload

UNIT = "11111111-1111-4111-8111-111111111111"
CHILD = "22222222-2222-4222-8222-222222222222"
USER = "33333333-3333-4333-8333-333333333333"


@pytest.fixture
def context():
    return TenantContext(user_id=USER, tenant_id="tenant", role="admin", request_id="test",
                         auth_source="profile", profile_found=True, profile_user_id_matches=True,
                         permissions=("*.read", "*.write"))


def test_enterprise_legacy_edits_preserved_but_new_internal_tiers_rejected():
    validate_enterprise({"enterprise_tier": "branch"}, {"enterprise_tier": "branch"})
    validate_enterprise({"enterprise_tier": "subsidiary"})
    with pytest.raises(HTTPException) as error:
        validate_enterprise({"enterprise_tier": "branch"})
    assert error.value.detail["code"] == "USE_OPERATIONAL_UNIT"


def test_hierarchy_rejects_cycles_foreign_and_inactive_parents():
    rows = [{"id": UNIT, "status": "active", "parent_unit_id": None},
            {"id": CHILD, "status": "active", "parent_unit_id": UNIT}]
    validate_unit_parent(None, CHILD, rows)
    for parent in (UNIT, CHILD, "foreign"):
        with pytest.raises(HTTPException):
            validate_unit_parent(UNIT, parent, rows)
    with pytest.raises(HTTPException):
        validate_unit_parent(None, UNIT, [{"id": UNIT, "status": "inactive"}])


def test_ownership_is_not_an_enterprise_reference(context):
    _, definition = definition_for("task")
    source = SimpleNamespace(get_record=Mock(return_value={"id": UNIT, "status": "active"}))
    payload = sanitize_create_payload("task", {"title": "Inspection", "operational_unit_id": UNIT, "enterprise_id": CHILD}, USER)
    assert payload["operational_unit_id"] == UNIT
    assert payload["enterprise_id"] == CHILD
    validate_record_unit(context, definition, payload, source)
    source.get_record.assert_called_with("operational_units", UNIT, "tenant")
    with pytest.raises(HTTPException):
        validate_record_unit(replace(context, role="manager"), definition, payload, source)
    validate_record_unit(replace(context, role="manager", managed_operational_unit_ids=(UNIT,)), definition, payload, source)
    source.get_record.return_value = None
    with pytest.raises(HTTPException):
        validate_record_unit(context, definition, payload, source)


def test_updates_cannot_change_tenant_or_creator():
    assert sanitize_update_payload("task", {"company_id": "other", "created_by": "other", "title": "Updated"}) == {"title": "Updated"}


@pytest.fixture
def client(monkeypatch, context):
    repo = SimpleNamespace(resolve_context=lambda *args, **kwargs: context)
    monkeypatch.setattr(routes, "SupabaseTenantContextRepository", lambda **kwargs: repo)
    monkeypatch.setattr(routes, "verify_tenant_access", lambda *args: {"role": context.role})
    monkeypatch.setattr(routes.supabase_source, "list_records", lambda *args, **kwargs: [])
    app = FastAPI()
    app.include_router(routes.router)
    return TestClient(app)


def test_unit_api_returns_contract_and_explicit_permissions(client):
    response = client.get("/tenant-context/operational-structure?company_id=tenant")
    assert response.status_code == 200
    data = response.json()
    assert data["contract"] == "operational-structure.v1"
    assert data["can_manage"] is True
    assert "department" in data["unit_types"]
    assert "department" not in data["enterprise_tiers"]


def test_member_cannot_mutate_structure(monkeypatch, context):
    repo = SimpleNamespace(resolve_context=lambda *args, **kwargs: replace(context, role="manager"))
    monkeypatch.setattr(routes, "SupabaseTenantContextRepository", lambda **kwargs: repo)
    monkeypatch.setattr(routes, "verify_tenant_access", lambda *args: {"role": "manager"})
    with pytest.raises(HTTPException) as error:
        routes.create_unit(routes.UnitWrite(company_id="tenant", unit_name="Finance", unit_type="department"))
    assert error.value.status_code == 403


def test_revoked_admin_cannot_use_cached_write_authority(monkeypatch, context):
    monkeypatch.setattr(routes, "SupabaseTenantContextRepository", lambda **kwargs: SimpleNamespace(resolve_context=lambda *args: context))
    monkeypatch.setattr(routes, "verify_tenant_access", lambda *args: {"role": "worker"})
    with pytest.raises(HTTPException) as error:
        routes._context("Bearer token", "tenant", write=True)
    assert error.value.status_code == 403


def test_units_and_memberships_use_atomic_governed_write(client, monkeypatch):
    commit = Mock(return_value={"id": UNIT, "company_id": "tenant", "unit_name": "Finance"})
    monkeypatch.setattr(routes, "_commit", commit)
    response = client.post("/tenant-context/operational-structure/units", json={"company_id": "tenant", "unit_name": " Finance ", "unit_type": "department"})
    assert response.status_code == 201
    payload = commit.call_args.args[3]
    assert payload["organization_id"] == "tenant"
    assert payload["unit_name"] == "Finance"
    assert payload["created_by"] == USER


def test_missing_migration_has_visible_failure(context, monkeypatch):
    monkeypatch.setattr(routes.supabase_source, "_request", Mock(side_effect=RuntimeError("RPC missing")))
    with pytest.raises(HTTPException) as error:
        routes._commit(None, context, "operational_unit", {})
    assert error.value.status_code == 503
    assert error.value.detail["code"] == "STRUCTURE_WRITE_UNAVAILABLE"


def test_foreign_account_cannot_be_given_membership(client, monkeypatch):
    monkeypatch.setattr(routes.supabase_source, "get_record", lambda *args: None)
    response = client.post("/tenant-context/operational-structure/memberships", json={
        "company_id": "tenant", "operational_unit_id": UNIT, "user_id": USER})
    assert response.status_code == 422


def test_non_admin_list_never_falls_back_to_tenant_wide_units(monkeypatch, context):
    scoped = replace(context, role="worker", allowed_operational_unit_ids=(UNIT,))
    monkeypatch.setattr(routes, "_context", lambda *args: (None, scoped))
    get = Mock(return_value={"id": UNIT, "company_id": "tenant", "unit_name": "Assigned unit"})
    monkeypatch.setattr(routes.supabase_source, "get_record", get)
    monkeypatch.setattr(routes.supabase_source, "list_records", Mock(side_effect=AssertionError("Unbounded tenant read")))
    data = routes.read_structure("tenant", "Bearer token")
    assert data["can_manage"] is False
    assert [row["id"] for row in data["units"]] == [UNIT]
    assert data["users"] == data["memberships"] == []
