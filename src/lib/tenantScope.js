/** Canonical reads never infer tenant ownership from email or repair it. */
export function requireTenant(currentUser) {
  if (!currentUser?.company_id) throw new Error("Choose a verified organization before accessing records.");
  return currentUser.company_id;
}

export function listTenantRecords(entity, currentUser, sort = "-created_date") {
  if (!currentUser) return Promise.resolve([]);
  return entity.filter({ company_id: requireTenant(currentUser) }, sort);
}
