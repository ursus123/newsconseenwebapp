import {useWorkspaceState} from "@/workspace/WorkspaceCore";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { readOperationalStructure, saveOperationalUnit, addUnitMembership, endUnitMembership } from "@/services/operationalStructureService";

const emptyUnit = { unit_name: "", unit_type: "department", parent_unit_id: "", status: "active" };
const input = "w-full rounded-lg border border-slate-300 bg-white p-2 text-sm";
const button = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const label = value => value.replaceAll("_", " ");

export default function OperationalUnits() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = useWorkspaceState("OperationalUnits.editing", null);
  const [unit, setUnit] = useWorkspaceState("OperationalUnits.unit", emptyUnit);
  const [membership, setMembership] = useState({ operational_unit_id: "", user_id: "", membership_role: "member" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const queryKey = ["operational-structure", user?.company_id, user?.id, user?.role];
  const query = useQuery({ queryKey, enabled: !!user?.company_id,
    queryFn: ({ signal }) => readOperationalStructure(user, signal), staleTime: 0, refetchOnMount: "always" });
  const data = query.data;
  const units = data?.units || [];
  const users = data?.users || [];
  const unitName = id => units.find(row => row.id === id)?.unit_name || "Outside this view";
  const userName = id => users.find(row => row.id === id)?.full_name || "Organization account";

  async function mutate(action, success) {
    setSaving(true); setError(""); setNotice("");
    try {
      await action();
      await qc.invalidateQueries({ queryKey: ["operational-structure"] });
      await qc.invalidateQueries({ queryKey: ["idjwiScopes"] });
      await qc.invalidateQueries({ predicate: query => String(query.queryKey[0]).startsWith("company-graph") });
      setNotice(success);
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }

  return <main className="space-y-5 text-slate-800">
    <header><h1 className="text-2xl font-bold">Operational units</h1>
      <p className="mt-1 text-sm text-slate-600">Organize departments, internal branches, warehouses and teams within your organization.</p></header>
    <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">What is this page?</summary>
      <p className="mt-3 text-sm">Administrators define internal structure and assign account memberships here. Units organize record ownership and give Idjwi and Company Graph an explicit operating scope. Membership and backend policy determine access; a hierarchy alone grants no permissions.</p>
      <p className="mt-2 text-sm">Use <Link className="text-emerald-700 underline" to="/Enterprises">Enterprises</Link> for organizations, customers, suppliers and distinct subsidiaries. Unit membership does not create a person profile link or assign tasks to workers.</p>
    </details>
    {!user?.company_id && <p role="alert">Choose an organization before managing its structure.</p>}
    {query.isPending && user?.company_id && <p role="status">Loading organization structure…</p>}
    {query.isError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4"><p>{query.error.message}</p><button type="button" className="mt-2 underline" onClick={() => query.refetch()}>Retry</button></div>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3">{notice}</p>}
    {data && !query.isError && <>
      <p className="text-sm text-slate-600">{data.status === "partial" ? "Partial structure: this view reached its record budget." : "Organization structure loaded."} {data.can_manage ? "You can manage units and memberships." : "Only units in your authorized memberships are shown."}</p>
      <section className="overflow-x-auto rounded-xl border bg-white p-4"><h2 className="mb-3 font-semibold">Units</h2>
        {units.length === 0 ? <p className="text-sm text-slate-600">No operational units in this view. Existing records remain organization-wide until explicitly assigned.</p> :
          <table className="w-full text-left text-sm"><thead><tr>{["Name", "Type", "Parent", "Status", "Actions"].map(title => <th className="p-2" scope="col" key={title}>{title}</th>)}</tr></thead>
            <tbody>{units.map(row => <tr key={row.id} className="border-t"><td className="p-2">{row.unit_name}</td><td className="p-2">{label(row.unit_type)}</td><td className="p-2">{row.parent_unit_id ? unitName(row.parent_unit_id) : "Organization"}</td><td className="p-2">{row.status}</td><td className="p-2">{data.can_manage && <button disabled={saving} type="button" className="text-emerald-700 underline" onClick={() => { setEditing(row.id); setUnit({ unit_name: row.unit_name, unit_type: row.unit_type, parent_unit_id: row.parent_unit_id || "", status: row.status }); }}>Edit {row.unit_name}</button>}</td></tr>)}</tbody>
          </table>}
      </section>
      {data.can_manage && <div className="grid gap-5 lg:grid-cols-2">
        <form className="space-y-3 rounded-xl border bg-white p-4" onSubmit={e => { e.preventDefault(); mutate(async () => { await saveOperationalUnit(user, { ...unit, parent_unit_id: unit.parent_unit_id || null }, editing); setEditing(null); setUnit(emptyUnit); }, "Unit saved. Its identity is available to Idjwi and Company Graph."); }}>
          <h2 className="font-semibold">{editing ? "Edit operational unit" : "Create operational unit"}</h2>
          <label className="block text-sm">Unit name<input className={input} value={unit.unit_name} required maxLength={200} onChange={e => setUnit({ ...unit, unit_name: e.target.value })} /></label>
          <label className="block text-sm">Unit type<select className={input} value={unit.unit_type} onChange={e => setUnit({ ...unit, unit_type: e.target.value })}>{data.unit_types.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
          <label className="block text-sm">Parent unit<select className={input} value={unit.parent_unit_id} onChange={e => setUnit({ ...unit, parent_unit_id: e.target.value })}><option value="">Organization</option>{units.filter(row => row.id !== editing && row.status === "active").map(row => <option key={row.id} value={row.id}>{row.unit_name}</option>)}</select></label>
          <label className="block text-sm">Status<select className={input} value={unit.status} onChange={e => setUnit({ ...unit, status: e.target.value })}>{["active", "inactive", "archived"].map(value => <option key={value}>{value}</option>)}</select></label>
          <button className={button} disabled={saving || data.status === "partial"}>Save unit</button>{editing && <button type="button" className="ml-3 text-sm underline" onClick={() => { setEditing(null); setUnit(emptyUnit); }}>Cancel edit</button>}
        </form>
        <form className="space-y-3 rounded-xl border bg-white p-4" onSubmit={e => { e.preventDefault(); mutate(() => addUnitMembership(user, membership), "Membership saved. Permissions are re-evaluated by the backend."); }}>
          <h2 className="font-semibold">Assign an account to a unit</h2>
          <label className="block text-sm">Unit<select className={input} required value={membership.operational_unit_id} onChange={e => setMembership({ ...membership, operational_unit_id: e.target.value })}><option value="">Choose unit</option>{units.filter(row => row.status === "active").map(row => <option key={row.id} value={row.id}>{row.unit_name}</option>)}</select></label>
          <label className="block text-sm">Account<select className={input} required value={membership.user_id} onChange={e => setMembership({ ...membership, user_id: e.target.value })}><option value="">Choose account</option>{users.map(row => <option key={row.id} value={row.id}>{row.full_name || "Unnamed account"} ({row.role})</option>)}</select></label>
          <label className="block text-sm">Membership role<select className={input} value={membership.membership_role} onChange={e => setMembership({ ...membership, membership_role: e.target.value })}>{["member", "lead", "manager", "administrator"].map(value => <option key={value}>{value}</option>)}</select></label>
          <p className="text-xs text-slate-600">Membership is unit-specific. It does not change the account’s organization-wide role.</p>
          <button className={button} disabled={saving}>Assign membership</button>
        </form>
      </div>}
      {data.can_manage && <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Memberships</h2><ul className="mt-3 divide-y">{data.memberships.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{userName(row.user_id)} · {unitName(row.operational_unit_id)} · {row.membership_role} · {row.status}</span>{row.status === "active" && <button type="button" disabled={saving} className="text-red-700 underline" onClick={() => mutate(() => endUnitMembership(user, row.id), "Membership ended. Its historical record is preserved.")}>End membership for {userName(row.user_id)}</button>}</li>)}</ul>{!data.memberships.length && <p className="mt-2 text-sm">No memberships assigned.</p>}</section>}
      {data.legacy_enterprises.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4"><h2 className="font-semibold">Existing enterprise structure needs review</h2><p className="mt-2 text-sm">These records use internal enterprise tiers. They have not been converted or reassigned. Review their organization identity, linked records, memberships and history before migration.</p><ul className="mt-2 list-inside list-disc text-sm">{data.legacy_enterprises.map(row => <li key={row.id}>{row.enterprise_name} ({label(row.enterprise_tier)})</li>)}</ul></section>}
    </>}
  </main>;
}
