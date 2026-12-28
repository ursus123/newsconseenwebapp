import { readSnapshot } from "../services/etlBatches.js";

export function inspectionLink(asset) {
  return "/QueryBuilder?" + new URLSearchParams({
    snapshot: asset.id, saved: asset.created_at, kind: asset.kind,
  });
}

// Migration 020 grants authenticated users insert and select only. Each save
// has a new root UUID. Never fall back to a name or the latest version.
export async function resolveAsset(client, company, id, expected) {
  const denied = () => Error("Saved version unavailable. Check access or reopen it from Warehouse.");
  if (!company || !id) throw denied();
  const query = () => client.from("etl_assets").select("*").eq("company_id", company);
  const {data: root, error} = await query().eq("id", id).single();
  if (error || !root || root.id !== id || root.company_id !== company) throw denied();
  if (expected && (
    !["warehouse", "raw", "report"].includes(root.kind) ||
    expected.kind !== root.kind || !expected.saved || expected.saved !== root.created_at
  )) throw denied();
  return readSnapshot(root, async ids => {
    const parts = await query().in("id", ids);
    if (parts.error || !parts.data) throw denied();
    return parts.data;
  });
}
