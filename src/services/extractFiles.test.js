import { test } from "node:test";
import assert from "node:assert/strict";
import { parseExtractFile, publicUrl } from "./extractFiles.js";
import { pipeline, stage } from "./etlGraph.js";
import { executePipeline } from "./pipelineExecution.js";
test("CSV preserves codes, JSON accepts records and web URLs require HTTPS", async () => {
  assert.deepEqual(
    await parseExtractFile(new File(['code,name\n001,"A, B"'], "a.csv")),
    [{ code: "001", name: "A, B" }],
  );
  assert.deepEqual(await parseExtractFile(new File(['[{"n":1}]'], "a.json")), [
    { n: 1 },
  ]);
  assert.throws(() => publicUrl("http://example.org"));
  assert.throws(() => publicUrl("https://user:pass@example.org"));
});
test("Excel worksheet choice", async () => {
  const { utils, write } = await import("xlsx");
  const book = utils.book_new();
  for (const n of ["A", "B"])
    utils.book_append_sheet(book, utils.json_to_sheet([{ n }]), n);
  const file = new File(
    [write(book, { type: "array", bookType: "xlsx" })],
    "test.xlsx",
  );
  assert.deepEqual(await parseExtractFile(file, "B"), [{ n: "B" }]);
  await assert.rejects(parseExtractFile(file, "C"), /worksheet/);
});
test("independent notebook source and all extract types", async () => {
  for (const k of [
    "api",
    "web",
    "connector",
    "file",
    "database",
    "table",
    "warehouseInput",
    "pythonInput",
    "snapshot",
  ])
    assert.equal(stage(k), "source");
  const graph = pipeline("extract", [["pythonInput"], ["warehouse"]]);
  const result = await executePipeline(graph, {
    notebook: async (tables) => {
      assert.deepEqual(tables, {});
      return { rows: [{ n: 1 }] };
    },
  });
  assert.equal(result.at(-1).rows[0].n, 1);
});
