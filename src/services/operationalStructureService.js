import { authHeaders, RAILWAY_URL } from "@/config/api";
import { requireTenant } from "@/lib/tenantScope";

async function request(user, path = "", { method = "GET", body, signal } = {}) {
  const companyId = requireTenant(user);
  const query = method === "GET" || !body ? `?company_id=${encodeURIComponent(companyId)}` : "";
  const response = await fetch(`${RAILWAY_URL}/tenant-context/operational-structure${path}${query}`, {
    method, signal, headers: await authHeaders(),
    ...(body ? { body: JSON.stringify({ ...body, company_id: companyId }) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.detail;
    throw new Error(typeof detail === "string" ? detail : detail?.message || `Organization structure is unavailable (${response.status}).`);
  }
  return data;
}

export const readOperationalStructure = (user, signal) => request(user, "", { signal });
export const saveOperationalUnit = (user, values, id) => request(user, id ? `/units/${encodeURIComponent(id)}` : "/units", { method: id ? "PATCH" : "POST", body: values });
export const addUnitMembership = (user, values) => request(user, "/memberships", { method: "POST", body: values });
export const endUnitMembership = (user, id) => request(user, `/memberships/${encodeURIComponent(id)}/end`, { method: "POST" });
