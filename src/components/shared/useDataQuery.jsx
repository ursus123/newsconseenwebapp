import { listTenantRecords, requireTenant } from "@/lib/tenantScope";

/** Tenant scope comes from authenticated context, never creator-email inference. */
export function useEntityListFn(currentUser) {
  return (entity, sort = "-created_date") => listTenantRecords(entity, currentUser, sort);
}

/**
 * Stamps new/updated records with the current tenant's company_id.
 * Every ordinary entity operation requires an explicit tenant, including for
 * platform administrators. Platform-wide operations have separate APIs.
 */
export function useWithScope(currentUser) {
  return (data) => {
    requireTenant(currentUser);

    return {
      ...data,
      created_by: currentUser.email,
      company_id: currentUser.company_id,
    };
  };
}

/**
 * Creates a tenant-scoped record and verifies its returned tenant identity.
 * A mismatch is an error, never permission to reassign an existing record.
 */
export async function createWithScope(entity, data, currentUser) {
  if (!currentUser) {
    throw new Error("Cannot create record before current user is loaded.");
  }

  if (!currentUser.company_id) {
    throw new Error("Cannot create record without a workspace company_id.");
  }

  const payload = {
    ...data,
    created_by: currentUser.email,
  };

  payload.company_id = requireTenant(currentUser);

  const created = await entity.create(payload);
  const expectedCompanyId = currentUser.company_id;

  if (expectedCompanyId && created?.id && created.company_id !== expectedCompanyId) {
    throw new Error("Saved record did not confirm the verified tenant. Refresh before retrying.");
  }

  return created;
}

/**
 * Keeps newly-created records visible immediately after a mutation succeeds,
 * even if Supabase indexing/refetching lags for a moment.
 */
export function addRecordToQueryCache(queryClient, queryKey, record) {
  if (!queryClient || !record?.id) return;

  const apply = () => queryClient.setQueriesData({ queryKey }, (existing) => {
    if (!Array.isArray(existing)) return existing;
    if (existing.some((row) => row?.id === record.id)) return existing;
    return [record, ...existing];
  });

  apply();
  globalThis.setTimeout?.(apply, 250);
  globalThis.setTimeout?.(apply, 1000);
}

/**
 * Builds a plain filter object for use outside React hooks.
 * Used in non-hook contexts like event handlers or utilities.
 */
export function buildQuery(currentUser, extraFilters = {}) {
  if (!currentUser?.company_id) return null;
  return { ...extraFilters, company_id: currentUser.company_id };
}

/**
 * Returns true if the current user is properly scoped to a tenant.
 * Use this to gate UI features that require tenant assignment.
 */
export function useIsTenantScoped(currentUser) {
  if (!currentUser) return false;
  return !!currentUser.company_id;
}
