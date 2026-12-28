import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createQueryTransfer} from "./core.js";
import {routeGuides} from "./routeGuides.js";

test("SQL handoffs are isolated, expire and can only be consumed once", t => {
  const first = createQueryTransfer(), second = createQueryTransfer();
  const clock = t.mock.method(Date, "now", () => 1);
  first.sendQuery("select 1","test");
  assert.equal(second.takeQuery(),undefined);
  assert.equal(first.takeQuery().sql,"select 1");
  assert.equal(first.takeQuery(),undefined);
  first.sendQuery("select 2","test");
  clock.mock.mockImplementation(()=>60001);
  assert.equal(first.takeQuery(),undefined);
});

test("only workspace destinations enter activity history",()=>{
  for(const route of ["ETL","QueryBuilder","app","Mobile","network","alerts","idjwi"])
    assert.ok(routeGuides[route]);
  for(const route of ["","*","login","onboarding","Pipelines","AttendanceRegister","ClientOnboarding","unknown"])
    assert.equal(Object.hasOwn(routeGuides,route),false);
});

test("service worker passes private and mutating requests to the network",()=>{
  const listeners = {};
  const origin = "https://workspace.test";
  vm.runInNewContext(fs.readFileSync("public/sw.js","utf8"),{
    URL, self:{location:{origin},addEventListener:(key,fn)=>listeners[key]=fn},
  });
  for (const [path,method,auth] of [
    ["/api/entities/Task","GET"],["/api/entities/Task","POST"],
    ["/assets/app.js","GET",true],["/rest/v1/etl_assets","GET"],
    ["https://other.test/assets/file.js","GET"],["/assets/app.js","PATCH"],
  ]) listeners.fetch({
    request:{url:new URL(path,origin).href,method,destination:"script",headers:{has:()=>auth}},
    respondWith:()=>assert.fail("Worker intercepted "+path),
  });
  assert.equal(listeners.sync,undefined);
});
