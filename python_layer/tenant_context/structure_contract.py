"""Organization identity and internal operating scope are separate contracts."""

from fastapi import HTTPException

UNIT_TYPES = ("department", "branch", "warehouse", "pharmacy", "field_team", "project",
              "temporary_operation", "operational_unit")
INTERNAL_ENTERPRISE_TIERS = frozenset({"regional_office", "branch", "department", "unit", "project"})
ENTERPRISE_TIERS = ("headquarters", "subsidiary", "franchise")


def invalid(message, code="OPERATIONAL_STRUCTURE_INVALID", status=422):
    raise HTTPException(status_code=status, detail={
        "code": code, "category": "validation" if status == 422 else "authorization",
        "message": message, "action": "review_operational_structure", "retryable": False,
    })


def validate_enterprise(payload, existing=None):
    tier = payload.get("enterprise_tier")
    if tier in INTERNAL_ENTERPRISE_TIERS and (not existing or tier != existing.get("enterprise_tier")):
        invalid("Create internal branches, departments and teams as operational units, not enterprises.",
                "USE_OPERATIONAL_UNIT")


def validate_unit_parent(unit_id, parent_id, units):
    """Only accept a same-tenant parent and reject direct or indirect cycles."""
    by_id = {str(row["id"]): row for row in units}
    visited = {str(unit_id)} if unit_id else set()
    current = str(parent_id) if parent_id else None
    while current:
        if current in visited:
            invalid("A unit cannot be its own ancestor.")
        visited.add(current)
        parent = by_id.get(current)
        if not parent or parent.get("status") != "active":
            invalid("Choose an active parent unit in this organization.")
        current = str(parent["parent_unit_id"]) if parent.get("parent_unit_id") else None


def validate_record_unit(context, definition, payload, source):
    field = definition.operational_unit_field
    if not field or not payload.get(field):
        return
    unit_id = str(payload[field])
    unit = source.get_record("operational_units", unit_id, context.tenant_id)
    if not unit or unit.get("status") != "active":
        invalid("Record ownership requires an active operational unit in the verified tenant.")
    if context.role not in {"admin", "super_admin"} and unit_id not in context.managed_operational_unit_ids:
        invalid("You cannot assign records to this operational unit.", "UNIT_WRITE_FORBIDDEN", 403)
