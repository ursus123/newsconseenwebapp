const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const db = new PGlite();
  const uid = "00000000-0000-0000-0000-000000000001";
  await db.exec(`create role authenticated; create role anon; create schema auth;
create function auth.uid() returns uuid language sql as $$ select '${uid}'::uuid $$;
create table user_profiles(id uuid,company_id text,role text);
insert into user_profiles values('${uid}','A','admin');
grant usage on schema auth to authenticated;
grant select on user_profiles to authenticated;`);
  const schema = fs.readFileSync("src/migrations/020_etl.sql","utf8").split("create function public.etl_update_products")[0];
  await db.exec(schema + "commit;");
  await db.exec(`insert into etl_assets(id,company_id,name,kind,source)
    values('${uid}','B','Election','raw','fixture'),
    (gen_random_uuid(),'A','Election','raw','fixture');`);
  await db.exec(
    fs.readFileSync("src/migrations/024_workspace_core.sql", "utf8"),
  );
  await db.exec("set role authenticated");
  const visible = async () => (await db.query("select company_id from etl_assets")).rows;
  assert.deepEqual(await visible(), [{company_id:"A"}]);
  await assert.rejects(db.query("update etl_assets set name='changed'"));
  const rpc = async (operation, item = {}, tenant = "A", actor = uid) =>
    (
      await db.query("select public.workspace_core($1,$2,$3,$4) as result", [
        tenant,
        actor,
        operation,
        JSON.stringify(item),
      ])
    ).rows[0].result;
  const draft = {
    revision: 0,
    graph: { name: "sample", nodes: [], edges: [] },
  };
  assert.equal((await rpc("save", draft)).revision, 1);
  await assert.rejects(rpc("save", draft), /conflict/);
  assert.equal((await rpc("save", { ...draft, revision: 1 })).revision, 2);
  await assert.rejects(rpc("read", {}, "B"));
  await assert.rejects(rpc("read", {}, "A", uid.replace(/1$/, "2")));
  const event = { page: "ETL", action: "opened", kind: "page" };
  await assert.rejects(rpc("event", { ...event, resourceId: uid }));
  await rpc("event", event);
  assert.equal((await rpc("history")).length, 1);
  await rpc("clear");
  assert.deepEqual(await rpc("history"), []);
  await assert.rejects(db.query("select * from workspace_private.drafts"));
  await db.exec(
    "reset role;update user_profiles set role='staff';set role authenticated",
  );
  await assert.rejects(rpc("read"));
  assert.deepEqual(await visible(), []);
  await db.exec("reset role;set role anon");
  await assert.rejects(rpc("history"));
  await db.close();
  console.log(
    "Workspace migration, revision conflicts, history, role and organization isolation passed",
  );
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
