import test from "node:test";
import assert from "node:assert/strict";
import { inspectionLink, resolveAsset } from "./asset.js";

const original = {
  name:"Election", id:"old", company_id:"A", kind:"raw",
  created_at:"2026-12-25T16:26:01+00:00", records:[{state:"AL"}]
};
const ref = Object.fromEntries(new URL(inspectionLink(original),"https://test.invalid").searchParams);
function fixture(row) {
  return {from(table) {
    assert.equal(table,"etl_assets");
    const filters = {};
    return {
      select(){return this;},
      eq(key,value){filters[key]=value;return this;},
      single(){
        assert.deepEqual(filters,{company_id:"A",id:original.id});
        return {data:row};
      }
    };
  }};
}

test("Warehouse links resolve the exact ETL version even with a timezone offset",async()=>{
  const client=fixture(original);
  assert.deepEqual(await resolveAsset(client,"A",ref.snapshot,ref),
    await resolveAsset(client,"A",original.id));
});

test("Missing, replaced, cross-company, child and non-dataset versions fail closed",async()=>{
  for(const row of [null, ...[{id:"new"},{created_at:"later"},{company_id:"B"},
    {definition:{batchParent:"other"}},{kind:"pipeline"}].map(delta=>({...original,...delta}))]){
    await assert.rejects(resolveAsset(fixture(row),"A",ref.snapshot,ref));
  }
});
