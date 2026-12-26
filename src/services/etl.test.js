import test from "node:test";
import assert from "node:assert/strict";
import { prepare, productDiff, validateRows } from "./etl.js";

test("filter before deduplication without changing input", () => {
  const rows = [
    { id: 1, name: "A" },
    { id: 1, name: "B" },
    { id: 1, name: "b" },
  ];
  assert.deepEqual(
    prepare(rows, { field: "name", contains: "b", unique: "id" }),
    [rows[1]],
  );
  assert.equal(rows.length, 3);
  assert.throws(() => prepare(rows, { field: "missing", contains: "" }));
  assert.throws(() => prepare(rows, { unique: "missing" }));
});
test("batch validation fails closed", () => {
  for (const rows of [[], [null], [{}], [[1]], Array(50001).fill({ a: 1 })])
    assert.throws(() => validateRows(rows));
});
test("product diff projects approved fields and rejects ambiguous matches", () => {
  const products = [
    { id: 1, description: "old" },
    { id: 2, description: "same" },
  ];
  const change = { id: 1, description: "new", price: 0 };
  assert.deepEqual(productDiff([change, products[1]], products), [
    { id: 1, before: "old", description: "new" },
  ]);
  for (const rows of [
    [change, change],
    [{ ...change, id: 3 }],
    [{ ...change, description: "" }],
  ])
    assert.throws(() => productDiff(rows, products));
});
