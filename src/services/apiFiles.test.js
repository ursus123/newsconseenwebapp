import { test } from "node:test";
import assert from "node:assert/strict";
import { executeRequest } from "./apiExtraction.js";
import { identifyFile, importFile, readBytes, reparse } from "./apiFiles.js";
import { requestSeries, mapSeries } from "./apiChain.js";

test("CSV preserves quoted values and codes, supports metadata and footer rows", async () => {
  const file = await identifyFile(
    new Blob(['note\ncode,city\n001,"City, East"\nTotal,1']),
    "auto",
    "text/csv",
    "result.csv",
  );
  assert.equal(file.sha256.length, 64);
  const result = await importFile(file, { header: 2, last: 3 });
  assert.deepEqual(result.data, [{ code: "001", city: "City, East" }]);
  await assert.rejects(importFile(file, { header: 3, first: 2 }), /header/);
});
test("TSV and delimited text with encoding choice", async () => {
  const file = await identifyFile(
    new Blob(["a\tb\n01\t05"]),
    "auto",
    "text/tab-separated-values",
    "test.tab",
  );
  assert.deepEqual((await importFile(file)).data, [{ a: "01", b: "05" }]);
  const custom = await identifyFile(
    new Blob(["x|y\n1|", new Uint8Array([233])]),
    "csv",
    "text/plain",
    "test.csv",
  );
  assert.deepEqual(
    (await importFile(custom, { encoding: "windows-1252", delimiter: "|" }))
      .data,
    [{ x: "1", y: "\u00e9" }],
  );
});
test("Excel worksheets can be reselected using original bytes", async (t) => {
  const { write, utils } = await import("xlsx");
  const book = utils.book_new();
  for (const name of ["One", "Two"])
    utils.book_append_sheet(
      book,
      utils.json_to_sheet([{ name, amount: 23 }]),
      name,
    );
  const bytes = write(book, { bookType: "xlsx", type: "array" });
  const mock = t.mock.method(globalThis, "fetch", async (_, req) => {
    assert.equal(JSON.parse(req.body).responseFormat, "auto");
    return new Response(bytes, {
      headers: {
        "X-ETL-Filename": "a.xlsx",
        "X-ETL-Content-Type": "application/octet-stream",
      },
    });
  });
  const result = await executeRequest(
    { url: "https://example.org/download", responseFormat: "auto" },
    true,
    () => true,
    async () => "test",
  );
  assert.equal(result.data[0].name, "One");
  const next = await reparse(result, { sheet: "Two" });
  assert.deepEqual(next.data, [{ name: "Two", amount: 23 }]);
  assert.equal(next.file.blob, result.file.blob);
  assert.equal(mock.mock.callCount(), 1);
});
test("chained downloads combine in order with saved settings", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response("col,value\n" + url.pathname + ",1\ntotal,1", {
        headers: { "Content-Type": "text/csv" },
      }),
  );
  const result = await requestSeries(
    {
      url: "https://example.org/{{id}}.csv",
      responseFormat: "auto",
      fileOptions: { last: 2 },
    },
    [{ id: "a" }, { id: "b" }],
    "all",
    () => true,
    (cfg, approve) => executeRequest(cfg, false, approve),
    "example.org",
  );
  assert.deepEqual(
    mapSeries(result, null).map((r) => r.col),
    ["/a.csv", "/b.csv"],
  );
});
test("reject empty, oversized and mismatched files, retain auto JSON", async () => {
  await assert.rejects(
    readBytes(new Response("x", { headers: { "content-length": "4500001" } })),
    /4.5/,
  );
  await assert.rejects(readBytes(new Response("")), /Empty/);
  await assert.rejects(
    identifyFile(new Blob(["<html>"]), "auto", "text/html", "login"),
    /HTML/,
  );
  await assert.rejects(
    identifyFile(new Blob(["a,b"]), "excel", "text/csv", "test.csv"),
    /format/,
  );
  assert.equal(
    await identifyFile(
      new Blob(['{"a":1}']),
      "auto",
      "application/json",
      "test",
    ),
    null,
  );
});
test("large files require a deliberate range instead of truncation", async () => {
  const file = await identifyFile(
    new Blob(["code,name\n" + "001,A\n".repeat(1012)]),
    "csv",
    "text/csv",
    "large.csv",
  );
  const result = await reparse({ file }, {});
  assert.throws(() => mapSeries(result, null), /1,000/);
  assert.equal(
    mapSeries(await reparse(result, { first: 1002, last: 1013 }), null).length,
    12,
  );
});

test("Auto keeps JSON endpoints compatible and rejects file errors before mapping", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [{ value: 1 }] }),
  );
  const query = () =>
    executeRequest(
      { url: "https://example.org/download", responseFormat: "auto" },
      false,
      () => true,
    );
  assert.deepEqual(mapSeries(await query(), null), [{ value: 1 }]);
  mock.mock.mockImplementation(
    async () =>
      new Response("header1,header2\n", {
        headers: { "Content-Type": "text/csv" },
      }),
  );
  const part = await query();
  assert.throws(() => mapSeries(part, null), /No rows/);
});
