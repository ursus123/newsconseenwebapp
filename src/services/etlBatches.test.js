import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshotInsert, readSnapshot, readTable } from "./etlBatches.js";
const asset = {
  kind: "warehouse",
  company_id: "tenant",
  name: "Large",
  definition: { version: 1 },
  records: Array.from({ length: 50000 }, (_, id) => ({ id })),
};
test("full 50,000 row snapshot round trips with bounded requests and ordered batches", async () => {
  const [root, ...parts] = snapshotInsert(asset);
  assert.equal(parts.length, 49);
  assert.equal(root.definition.totalRows, 50000);
  assert.equal(root.definition.version, 1);
  const out = await readSnapshot(root, async (ids) => {
    assert.ok(ids.length <= 16);
    return parts.filter((p) => ids.includes(p.id)).reverse();
  });
  assert.deepEqual(out.records, asset.records);
  assert.equal(out.row_count, 50000);
});
test("byte batching, old snapshots, invalid or missing parts", async () => {
  const old = { ...asset, records: [{ id: 1 }] };
  assert.equal(snapshotInsert(old), old);
  assert.equal(await readSnapshot(old), old);
  const [root, part] = snapshotInsert({
    ...asset,
    records: [{ text: "a".repeat(1500000) }, { text: "a".repeat(1500000) }],
  });
  assert.equal(part.records.length, 1);
  for (const response of [
    [],
    [{ ...part, company_id: "other" }],
    [{ ...part, definition: {} }],
    [{ ...part, records: [] }],
  ]) {
    await assert.rejects(
      readSnapshot(root, async () => response),
      /incomplete/,
    );
  }
  await assert.rejects(readSnapshot(part), /incomplete/);
});
test("table reader handles a server cap below requested size and detects inconsistent pages", async () => {
  const data = asset.records.slice(0, 2005);
  assert.deepEqual(
    await readTable(async (start) => ({
      count: data.length,
      data: data.slice(start, start + 300),
    })),
    data,
  );
  await assert.rejects(
    readTable(async () => ({ count: 2000, data: [{ id: 1 }] })),
    /repeated/,
  );
  await assert.rejects(
    readTable(async (start) => ({ count: 2000 + start, data: [{ id: 1 }] })),
    /changed/,
  );
  await assert.rejects(
    readTable(async () => ({ count: 50001, data: [] })),
    /50,000/,
  );
});
