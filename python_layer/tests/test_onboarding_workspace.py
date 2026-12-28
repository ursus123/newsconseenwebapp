from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import HTTPException

from onboarding import routes


def setup_workspace(monkeypatch, profile):
    monkeypatch.setattr(routes, "verify_supabase_user", lambda token: {"id": "founder", "email": "founder@example.com"})
    request = Mock(side_effect=[SimpleNamespace(json=lambda: [profile]),
                               SimpleNamespace(json=lambda: [{"id": "workspace", "company_id": "tenant"}])])
    monkeypatch.setattr(routes.supabase_source, "_request", request)
    monkeypatch.setattr(routes.supabase_source, "get_record", lambda *args: None)
    update = Mock(return_value={"id": "founder"})
    monkeypatch.setattr(routes.supabase_source, "update_record", update)
    return request, update


def details():
    return routes.CreateWorkspaceRequest(enterprise_name="WECAN", enterprise_type="nonprofit", industry="education", country="United States", full_name="Founder")


def test_existing_admin_keeps_tenant_and_role(monkeypatch):
    request, update = setup_workspace(monkeypatch, {"company_id": "existing", "role": "admin"})
    routes.create_workspace(details(), "Bearer token")
    payload = request.call_args.kwargs["json"]
    assert payload["company_id"] == "existing"
    assert payload["enterprise_type"] == "nonprofit"
    assert "enterprise_subtype" not in payload
    assert update.call_args.args[2] == {"full_name": "Founder"}


def test_new_founder_has_tenant_before_insert(monkeypatch):
    request, update = setup_workspace(monkeypatch, {"company_id": None, "role": "user"})
    routes.create_workspace(details(), "Bearer token")
    payload = request.call_args.kwargs["json"]
    assert payload["company_id"] == payload["id"]
    assert update.call_args.args[2]["company_id"] == payload["id"]
    assert update.call_args.args[2]["role"] == "admin"


def test_member_cannot_create_workspace(monkeypatch):
    request, update = setup_workspace(monkeypatch, {"company_id": "existing", "role": "worker"})
    with pytest.raises(HTTPException) as exc:
        routes.create_workspace(details(), "Bearer token")
    assert exc.value.status_code == 403
    assert request.call_count == 1
    update.assert_not_called()


def test_retry_reuses_workspace(monkeypatch):
    request, _ = setup_workspace(monkeypatch, {"company_id": None, "role": "user"})
    monkeypatch.setattr(routes.supabase_source, "get_record", lambda *args: {"id": "workspace", "company_id": args[2]})
    routes.create_workspace(details(), "Bearer token")
    assert request.call_count == 1
