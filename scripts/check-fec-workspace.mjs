import assert from "node:assert/strict";
import fs from "node:fs";
import xlsx from "xlsx";
import { rowsHash, sha256 } from "../src/services/etlProvenance.js";

// Public workbook only. Expected digests transcribed from the saved lineage.
export async function profileElection(path) {
  const bytes = fs.readFileSync(path);
  assert.equal(await sha256(bytes), "68acdee2924d771b92a05cd950dec850b462c633c05563207ac7e206116e7366");
  const sheet = xlsx.read(bytes, { type: "buffer" }).Sheets["OFFICIAL 2024 PRES GE RESULTS"];
  assert.ok(sheet);
  const source = xlsx.utils.sheet_to_json(sheet, {defval:null, blankrows:true});
  const rows = source.slice(0,51);
  assert.equal(await rowsHash(rows),"17020ad866352d79a4422db66d7ca51d2fef4e99f9158092217a812c81d73c8a");
  assert.deepEqual(rows.map(r=>r.STATE).sort(),
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ").sort());
  const fields = Object.keys(rows[0]);
  assert.equal(fields.length,31);
  const totals = source[51];
  assert.equal(totals.STATE,"Total:");
  const missing = {};
  for (const field of fields.slice(1)) {
    const values = rows.map(r=>r[field]);
    missing[field] = values.filter(x=>x===null).length;
    assert.ok(values.every(x=>x===null || (Number.isSafeInteger(x) && x>=0)),field);
    assert.equal(values.reduce((n,x)=>n+(x??0),0),totals[field],field);
  }
  for(const key of ["HARRIS","TRUMP","TOTAL VOTES","ELECTORAL VOTES"]) assert.equal(missing[key],0);
  function normalize(keys,total) {
    return rows.flatMap(row=>{
      const entries = keys.map(field=>({state:row.STATE,field,votes:row[field]}));
      assert.equal(entries.reduce((n,e)=>n+(e.votes??0),0),row[total],row.STATE+" "+total);
      return entries;
    });
  }
  // Preserve blanks. Only sums treat empty entries as contributing nothing.
  const popular = normalize(fields.slice(4,-1),"TOTAL VOTES");
  const electoral = normalize(fields.slice(2,4),"ELECTORAL VOTES");
  return {rows,popular,electoral,missing,totals};
}

if (process.argv[1]?.endsWith("check-fec-workspace.mjs")) {
  const {rows,popular,electoral,totals,missing} = await profileElection(process.argv[2]);
  console.log({statesAndDC:rows.length,popular:popular.length,electoral:electoral.length,
    votes:totals["TOTAL VOTES"],electors:totals["ELECTORAL VOTES"],missing});
}
