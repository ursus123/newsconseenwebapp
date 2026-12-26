const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
(async () => {
  const db = new PGlite();
  await db.exec(`
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
create table user_profiles(id uuid, role text, company_id text);
create table products(id text,description text,company_id text);
insert into user_profiles values(auth.uid(),'admin','a');
insert into products values('1','old','a'),('2','private','b');
grant usage on schema auth to authenticated;
grant select on user_profiles,products to authenticated;
grant update on products to authenticated;
`);
  await db.exec(
    require("fs").readFileSync("src/migrations/020_etl.sql", "utf8"),
  );
  await db.exec("set role authenticated");
  const load = (edits) =>
    db.query("select etl_update_products('a',$1,'example','products')", [
      JSON.stringify(edits),
    ]);
  const edit = { id: "1", before: "old", description: "new" };
  await assert.rejects(
    load([edit, { id: "2", before: "private", description: "wrong" }]),
    /unavailable/,
  );
  await load([edit]);
  await assert.rejects(load([edit]), /unavailable/);
  await assert.rejects(
    db.exec(
      "insert into etl_assets(company_id,name,kind,source) values('b','bad','report','demo')",
    ),
    /row-level/,
  );
  await db.exec(
    "insert into etl_assets(company_id,name,kind,source,records) values('a','good','report','demo','[{\"total\":2}]')",
  );
  assert.equal((await db.query("select * from etl_assets")).rows.length, 2);
  await db.exec(
    "reset role; update user_profiles set role='staff';set role authenticated",
  );
  assert.equal((await db.query("select * from etl_assets")).rows.length, 0);
  console.log(
    "PostgreSQL migration, rollback, stale edit, tenant, report and role checks passed",
  );
  await db.close();
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
