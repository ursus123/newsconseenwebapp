"""Governed administration of existing first-class operational-unit tables."""

from uuid import UUID

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from data_sources import supabase_source
from onboarding.auth import verify_tenant_access
from .supabase_repository import SupabaseTenantContextRepository
from .structure_contract import UNIT_TYPES, ENTERPRISE_TIERS, invalid, validate_unit_parent

router = APIRouter(prefix="/tenant-context/operational-structure", tags=["Operational structure"])
LIMIT = 500
UNIT_FIELDS = ("id", "company_id", "organization_id", "unit_name", "unit_type", "parent_unit_id", "status")
MEMBERSHIP_FIELDS = ("id", "operational_unit_id", "user_id", "membership_role", "status", "valid_from", "valid_to")


class UnitWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    company_id: str
    unit_name: str = Field(min_length=1, max_length=200)
    unit_type: str
    parent_unit_id: UUID | None = None
    status: str = "active"


class MembershipWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    company_id: str
    operational_unit_id: UUID
    user_id: UUID
    membership_role: str = "member"


def _context(authorization, company_id, *, write=False):
    repo = SupabaseTenantContextRepository(verifier=verify_tenant_access)
    context = repo.resolve_context(authorization, company_id)
    if write:
        # A revoked administrator role must not survive the read-context cache.
        access = verify_tenant_access(authorization, company_id)
        if access.get("role") not in {"admin", "super_admin"}:
            invalid("Only an organization administrator may change units or memberships.", "UNIT_ADMIN_REQUIRED", 403)
    if write and context.role not in {"admin", "super_admin"}:
        invalid("Only an organization administrator may change units or memberships.", "UNIT_ADMIN_REQUIRED", 403)
    return repo, context


def _rows(table, tenant, **kwargs):
    return supabase_source.list_records(table, company_id=tenant, limit=LIMIT + 1, **kwargs)


def _all_units(context):
    rows = _rows("operational_units", context.tenant_id, fields=UNIT_FIELDS)
    if len(rows) > LIMIT:
        raise HTTPException(status_code=409, detail="Structure exceeds this editor's 500-unit budget. Use a bounded administration workflow.")
    return rows


def _commit(repo, context, entity, payload, record_id=None):
    # The service-only RPC commits the mutation and its canonical audit event
    # in one transaction. Missing migration is a visible error, never a bypass.
    try:
        response = supabase_source._request(
            "POST", "rpc/write_operational_structure", headers=supabase_source._headers(),
            json={"p_entity": entity, "p_id": record_id,
                  "p_payload": {**payload, "company_id": context.tenant_id}, "p_actor": context.user_id},
        )
        record = response.json()
        if not isinstance(record, dict) or not record.get("id"):
            raise ValueError("Incomplete canonical write response")
    except Exception as exc:
        raise HTTPException(status_code=503, detail={
            "code": "STRUCTURE_WRITE_UNAVAILABLE", "category": "data_source",
            "message": "The unit could not be saved. Verify migration 019 and retry.",
            "action": "verify_structure_migration", "retryable": True,
        }) from exc
    from .snapshot_cache import invalidate_tenant
    from .supabase_repository import _invalidate_context_cache
    from company_graph.cache import invalidate as invalidate_graph
    invalidate_tenant(context.tenant_id)
    _invalidate_context_cache(context.tenant_id)
    invalidate_graph(context.tenant_id)
    return record


@router.get("")
def read_structure(company_id: str = Query(...), authorization: str | None = Header(None)):
    _, context = _context(authorization, company_id)
    admin = context.role in {"admin", "super_admin"}
    if admin:
        units = _rows("operational_units", context.tenant_id, fields=UNIT_FIELDS)
        memberships = _rows("operational_unit_memberships", context.tenant_id, fields=MEMBERSHIP_FIELDS)
        users = _rows("user_profiles", context.tenant_id, fields=("id", "full_name", "role"))
        legacy = _rows("enterprises", context.tenant_id,
                       fields=("id", "enterprise_name", "enterprise_tier", "parent_enterprise_id"),
                       filters={"enterprise_tier": ["regional_office", "branch", "department", "unit", "project"]})
    else:
        units = []
        # No hierarchy-derived access: each returned unit is an explicitly verified membership.
        for unit_id in context.allowed_operational_unit_ids[:LIMIT]:
            unit = supabase_source.get_record("operational_units", unit_id, context.tenant_id, fields=UNIT_FIELDS)
            if unit:
                units.append(unit)
        memberships, users, legacy = [], [], []
    partial = any(len(rows) > LIMIT for rows in (units, memberships, users, legacy)) or (
        not admin and len(context.allowed_operational_unit_ids) > LIMIT)
    return {
        "contract": "operational-structure.v1", "company_id": context.tenant_id,
        "status": "partial" if partial else "available", "limit": LIMIT,
        "can_manage": admin, "unit_types": UNIT_TYPES, "enterprise_tiers": ENTERPRISE_TIERS,
        "units": units[:LIMIT], "memberships": memberships[:LIMIT], "users": users[:LIMIT],
        "legacy_enterprises": legacy[:LIMIT],
        "legacy_policy": "review_required_no_automatic_conversion",
    }


def _save_unit(body, authorization, unit_id=None):
    repo, context = _context(authorization, body.company_id, write=True)
    if body.unit_type not in UNIT_TYPES or body.status not in {"active", "inactive", "archived"}:
        invalid("Choose a registered unit type and status.")
    if not body.unit_name.strip():
        invalid("Unit name is required.")
    units = _all_units(context)
    validate_unit_parent(unit_id, body.parent_unit_id, units)
    if unit_id and not any(str(row["id"]) == str(unit_id) for row in units):
        raise HTTPException(status_code=404, detail="Operational unit not found in this organization")
    if unit_id and body.status != "active" and any(
        str(row.get("parent_unit_id")) == str(unit_id) and row.get("status") == "active" for row in units
    ):
        invalid("Move or deactivate active child units before deactivating their parent.")
    payload = body.model_dump(mode="json", exclude={"company_id"})
    payload["unit_name"] = body.unit_name.strip()
    if unit_id:
        record = _commit(repo, context, "operational_unit", payload, str(unit_id))
    else:
        payload.update(organization_id=context.tenant_id, created_by=context.user_id)
        record = _commit(repo, context, "operational_unit", payload)
    return {"record": record, "contract": "operational-structure.v1"}


@router.post("/units", status_code=201)
def create_unit(body: UnitWrite, authorization: str | None = Header(None)):
    return _save_unit(body, authorization)


@router.patch("/units/{unit_id}")
def update_unit(unit_id: UUID, body: UnitWrite, authorization: str | None = Header(None)):
    return _save_unit(body, authorization, str(unit_id))


@router.post("/memberships", status_code=201)
def add_membership(body: MembershipWrite, authorization: str | None = Header(None)):
    repo, context = _context(authorization, body.company_id, write=True)
    if body.membership_role not in {"member", "lead", "manager", "administrator"}:
        invalid("Choose a registered membership role.")
    unit = supabase_source.get_record("operational_units", str(body.operational_unit_id), context.tenant_id)
    user = supabase_source.get_record("user_profiles", str(body.user_id), context.tenant_id)
    if not unit or unit.get("status") != "active" or not user:
        invalid("Choose an active unit and an account in this organization.")
    existing = _rows("operational_unit_memberships", context.tenant_id,
                     filters={"operational_unit_id": str(body.operational_unit_id), "user_id": str(body.user_id), "status": "active"})
    if existing:
        raise HTTPException(status_code=409, detail="End the existing active membership before assigning another role.")
    payload = body.model_dump(mode="json", exclude={"company_id"})
    payload.update(status="active", permissions=[])
    return {"record": _commit(repo, context, "operational_unit_membership", payload)}


@router.post("/memberships/{membership_id}/end")
def end_membership(membership_id: UUID, company_id: str = Query(...), authorization: str | None = Header(None)):
    from datetime import datetime, timezone
    repo, context = _context(authorization, company_id, write=True)
    if not supabase_source.get_record("operational_unit_memberships", str(membership_id), context.tenant_id):
        raise HTTPException(status_code=404, detail="Membership not found in this organization")
    return {"record": _commit(repo, context, "operational_unit_membership",
                              {"status": "ended", "valid_to": datetime.now(timezone.utc).isoformat()}, str(membership_id))}
