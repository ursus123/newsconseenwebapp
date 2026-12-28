import test from "node:test";
import assert from "node:assert/strict";
import { listTenantRecords, requireTenant } from "./tenantScope.js";

test("tenant lists use one verified tenant filter and never creator-email repair", async () => {
  const calls = [];
  const entity = { filter: async (...args) => { calls.push(args); return [{ id: "row", company_id: "tenant" }]; } };
  const result = await listTenantRecords(entity, { company_id: "tenant", email: "same@example.com" });
  assert.equal(result.length, 1);
  assert.deepEqual(calls, [[{ company_id: "tenant" }, "-created_date"]]);
});

test("even a platform administrator must choose an explicit tenant", () => {
  assert.throws(() => requireTenant({ role: "super_admin" }), /verified organization/);
});

test("source failures stay visible instead of turning into empty results", async () => {
  await assert.rejects(listTenantRecords({ filter: async () => { throw new Error("Unavailable"); } }, { company_id: "tenant" }), /Unavailable/);
});
