/** Disposable embedded PostgreSQL verification; never opens the configured DB.
 * Usage: node scripts/validate-operational-structure-migration.mjs <pglite-module-path>
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

if (!process.argv[2]) throw new Error("Pass the installed PGlite module path (temporary test dependency).");
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
let checks = 0;
const admin = "10000000-0000-4000-8000-000000000001";
const worker = "10000000-0000-4000-8000-000000000002";
const foreign = "10000000-0000-4000-8000-000000000003";
const member = "10000000-0000-4000-8000-000000000004";

async function reject(sql, params, pattern) {
  await assert.rejects(db.query(sql, params), pattern);
  checks++;
}
async function write(entity, payload, id = null) {
  const result = await db.query("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4) AS record", [entity, id, JSON.stringify(payload), admin]);
  return result.rows[0].record;
}
async function eventCount() { return Number((await db.query("SELECT count(*) AS n FROM operational_structure_events")).rows[0].n); }

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role;
    CREATE TABLE public.user_profiles(id uuid PRIMARY KEY REFERENCES auth.users, company_id text, role text, full_name text);
    CREATE FUNCTION public.my_company_id() RETURNS text LANGUAGE sql STABLE AS $$ SELECT company_id FROM public.user_profiles WHERE id=auth.uid() $$;
    CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
    CREATE TABLE enterprises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id text, enterprise_name text, enterprise_tier text, parent_enterprise_id uuid);
  `);
  // Minimal compatible shells isolate the migration from unrelated data/model setup.
  for (const table of ["persons", "products", "services", "tasks", "transactions", "relationships", "addresses", "documents", "schedules", "signals", "channels", "territories", "animals", "plots", "observations", "insights", "recommendations", "decisions", "risks", "opportunities"]) {
    await db.exec(`CREATE TABLE ${table}(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id text);`);
  }
  await db.query("INSERT INTO auth.users VALUES ($1),($2),($3),($4)", [admin, worker, foreign, member]);
  await db.query("INSERT INTO user_profiles(id,company_id,role) VALUES ($1,'a','admin'),($2,'a','worker'),($3,'b','admin'),($4,'a','worker')", [admin, worker, foreign, member]);
  await db.exec("INSERT INTO enterprises(company_id,enterprise_name,enterprise_tier) VALUES ('a','Legacy department','department')");
  await db.exec(await readFile("src/migrations/004_operational_units_and_relationship_registry.sql", "utf8"));
  await db.exec(await readFile("src/migrations/019_operational_structure_adoption.sql", "utf8"));
  checks++;
  await reject("INSERT INTO enterprises(company_id,enterprise_tier) VALUES ('a','department')", [], /operational units/);
  await db.exec("UPDATE enterprises SET enterprise_name='Preserved legacy' WHERE enterprise_tier='department'");
  assert.equal((await db.query("SELECT count(*) AS n FROM enterprises")).rows[0].n, 1); checks++;
  const parent = await write("operational_unit", { company_id: "a", organization_id: "a", unit_name: "Clinic", unit_type: "branch", created_by: admin });
  const child = await write("operational_unit", { company_id: "a", organization_id: "a", unit_name: "Pharmacy", unit_type: "pharmacy", parent_unit_id: parent.id });
  assert.equal(child.company_id, "a"); checks++;
  const before = await eventCount();
  await reject("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4)", ["operational_unit", parent.id, JSON.stringify({company_id:"a",parent_unit_id:child.id}), admin], /cycle/);
  assert.equal(await eventCount(), before); checks++;
  await reject("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4)", ["operational_unit", parent.id, JSON.stringify({company_id:"a",status:"inactive"}), admin], /Active child/);
  await db.query("INSERT INTO operational_units(company_id,organization_id,unit_name,unit_type) VALUES ('b','b','Foreign','department')");
  const foreignUnit = (await db.query("SELECT id FROM operational_units WHERE company_id='b'")).rows[0].id;
  await reject("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4)", ["operational_unit", null, JSON.stringify({company_id:"a",organization_id:"a",unit_name:"Bad parent",unit_type:"department",parent_unit_id:foreignUnit}),admin], /same tenant/);
  await reject("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4)", ["operational_unit_membership",null,JSON.stringify({company_id:"a",operational_unit_id:child.id,user_id:foreign}),admin], /same tenant/);
  const membership = await write("operational_unit_membership", {company_id:"a",operational_unit_id:child.id,user_id:worker,membership_role:"member"});
  await reject("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4)", ["operational_unit_membership",null,JSON.stringify({company_id:"a",operational_unit_id:child.id,user_id:worker}),admin], /active membership/);
  assert.equal(await eventCount(), before + 1); checks++;
  await reject("DELETE FROM operational_structure_events", [], /append-only/);
  await db.exec("ALTER TABLE operational_structure_events ADD CONSTRAINT synthetic_audit_failure CHECK (current_record->>'unit_name' IS DISTINCT FROM 'Audit failure')");
  await reject("SELECT public.write_operational_structure($1,$2,$3::jsonb,$4)", ["operational_unit",null,JSON.stringify({company_id:"a",organization_id:"a",unit_name:"Audit failure",unit_type:"department"}),admin], /synthetic_audit_failure/);
  assert.equal((await db.query("SELECT count(*) AS n FROM operational_units WHERE unit_name='Audit failure'")).rows[0].n, 0); checks++;
  await db.exec("ALTER TABLE operational_structure_events DROP CONSTRAINT synthetic_audit_failure");
  await reject("INSERT INTO operational_unit_relationships(company_id,source_unit_id,target_unit_id,predicate) VALUES ('a',$1,$2,'supports')", [child.id,foreignUnit], /same tenant/);
  // Deliberately grant table privileges: RLS, not missing grants, must deny writes.
  await db.exec("GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated; GRANT SELECT ON auth.users TO authenticated;");
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [worker]);
  await db.exec("SET ROLE authenticated");
  const own = await db.query("SELECT id FROM operational_units");
  assert.deepEqual(own.rows.map(row => row.id), [child.id]); checks++;
  await reject("INSERT INTO operational_unit_memberships(company_id,operational_unit_id,user_id) VALUES ('a',$1,$2)", [child.id,worker], /row-level security/);
  await reject("SELECT public.write_operational_structure('operational_unit',null,'{}'::jsonb,$1)", [worker], /permission denied/);
  assert.equal((await db.query("SELECT * FROM operational_structure_events")).rows.length, 0); checks++;
  await db.exec("RESET ROLE");
  await write("operational_unit_membership", {company_id:"a",status:"ended",valid_to:new Date().toISOString()}, membership.id);
  await db.exec("SET ROLE authenticated");
  assert.equal((await db.query("SELECT * FROM operational_units")).rows.length, 0); checks++;
  await db.exec("RESET ROLE");
  const events = await db.query("SELECT actor_user_id FROM operational_structure_events");
  assert.ok(events.rows.every(row => row.actor_user_id === admin)); checks++;
  const later = new Date(Date.now()+86400000).toISOString();
  await db.query("INSERT INTO operational_unit_memberships(company_id,operational_unit_id,user_id,valid_from) VALUES ('a',$1,$2,$3)", [parent.id,member,later]);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [member]);
  await db.exec("SET ROLE authenticated");
  assert.equal((await db.query("SELECT * FROM operational_units")).rows.length, 0); checks++;
  await db.exec("RESET ROLE");
  console.log(`PASS: ${checks} disposable PostgreSQL checks (migration execution, legacy preservation, atomic audit, hierarchy, cross-tenant references, RLS, membership validity).`);
} finally { await db.close(); }
