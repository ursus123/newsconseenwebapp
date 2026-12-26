import { test } from "node:test";
import assert from "node:assert/strict";
import { executeRequest, fetchConnection } from "./apiExtraction.js";
import { paginate } from "./apiPagination.js";
import { pipeline, serializePipeline, restorePipeline } from "./etlGraph.js";
import { executePipeline } from "./pipelineExecution.js";
import { snapshotInsert, readSnapshot } from "./etlBatches.js";
const url = "https://example.org/data";
const run = (pagination, options = {}) =>
  executeRequest(
    { url, pagination },
    false,
    () => true,
    undefined,
    undefined,
    options,
  );
test("saved API maps nested records past 1,000 into one reassembled warehouse output", async (t) => {
  const config = {
    url,
    params: { state: "NY" },
    pagination: {
      mode: "page",
      rowsPath: "body.results",
      size: 600,
      stopShort: true,
    },
  };
  const notebooks = {
    n: {
      id: "n",
      name: "Source",
      type: "api",
      connected: true,
      cells: [
        { id: "cell", type: "api_config", source: JSON.stringify(config) },
      ],
    },
  };
  const graph = restorePipeline(
    serializePipeline(
      pipeline("Large", [
        [
          "api",
          {
            source: "api",
            notebookId: "n",
            cellId: "cell",
            apiMapping: {
              path: ["body", "results"],
              columns: [{ path: ["index"], name: "id" }],
            },
          },
        ],
        ["warehouse"],
      ]),
    ),
  );
  let confirmed = 0,
    trace;
  t.mock.method(globalThis, "fetch", async (u) => {
    const q = u.searchParams;
    assert.equal(q.get("per_page"), "600");
    assert.equal(q.get("state"), "NY");
    const start = (Number(q.get("page")) - 1) * 600;
    return Response.json({
      body: {
        results: Array.from(
          { length: Math.min(600, 2147 - start) },
          (_, i) => ({ index: start + i }),
        ),
      },
    });
  });
  const output = await executePipeline(graph, {
    read: () =>
      fetchConnection(
        graph.nodes[0].data,
        notebooks,
        () => ++confirmed,
        undefined,
        (r) => (trace = r),
      ),
  });
  assert.equal(confirmed, 1);
  assert.equal(trace.diagnostics.pages, 4);
  const records = output.at(-1).rows;
  assert.equal(records.length, 2147);
  const [root, ...parts] = snapshotInsert({
    company_id: "test",
    kind: "warehouse",
    definition: graph,
    records,
  });
  const reloaded = await readSnapshot(root, async () => parts.reverse());
  assert.equal(reloaded.records[2146].id, 2146);
  assert.deepEqual(reloaded.records, records);
});
test("offset uses observed sizes through an empty page, including provider caps", async (t) => {
  const offsets = [];
  t.mock.method(globalThis, "fetch", async (u) => {
    const offset = Number(u.searchParams.get("skip"));
    offsets.push(offset);
    return Response.json(offset === 3 ? [] : [{ offset }]);
  });
  const result = await run({ mode: "offset", param: "skip", size: 50 });
  assert.deepEqual(offsets, [0, 1, 2, 3]);
  assert.equal(result.data.length, 3);
});
test("cursor is escaped and sent via server while preserving params", async (t) => {
  const tokens = [];
  t.mock.method(globalThis, "fetch", async (u, init) => {
    assert.equal(u, "/api/etl");
    const query = new URL(JSON.parse(init.body).url).searchParams;
    assert.equal(query.get("lang"), "en");
    tokens.push(query.get("after"));
    return Response.json({
      items: [{ id: tokens.length }],
      meta: { next: tokens.length === 1 ? "ab+/=&" : null },
    });
  });
  const result = await executeRequest(
    {
      url,
      params: { lang: "en" },
      pagination: { mode: "cursor", param: "after", nextPath: "meta.next" },
    },
    true,
    () => true,
    async () => "session",
  );
  assert.deepEqual(tokens, [null, "ab+/=&"]);
  assert.equal(result.data.items.length, 2);
});
test("relative next links keep the provider query, invalid destinations stop before sending", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (u) =>
    Response.json({
      data: [{ id: u.search }],
      links: { next: u.search ? null : "?after=2" },
    }),
  );
  assert.deepEqual((await run({ mode: "next" })).data.data, [
    { id: "" },
    { id: "?after=2" },
  ]);
  for (const link of [
    "https://other.org/page",
    "http://example.org/page",
    "//user:pw@example.org/foo",
    "#fragment",
  ]) {
    const before = mock.mock.callCount();
    mock.mock.mockImplementation(async () =>
      Response.json({ items: [], links: { next: link } }),
    );
    await assert.rejects(run({ mode: "next" }), /same HTTPS/);
    assert.equal(mock.mock.callCount(), before + 1);
  }
});
test("invalid and incomplete runs never deliver partial rows", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [{ id: 1 }], next_cursor: "same" }),
  );
  await assert.rejects(run({ mode: "offset" }), /Repeated page/);
  await assert.rejects(run({ mode: "page", maxPages: 1 }), /page limit/);
  await assert.rejects(run({ mode: "offset", rowsPath: "missing" }), /array/);
  await assert.rejects(run({ mode: "page", size: 0 }), /Page size/);
  await assert.rejects(run({ mode: "page", maxPages: 101 }), /Maximum pages/);
  await assert.rejects(
    executeRequest(
      { url, method: "POST", pagination: { mode: "next" } },
      true,
      () => true,
    ),
    /JSON GET/,
  );
  mock.mock.mockImplementation(async (u) =>
    Response.json({ items: [{ id: u.search }], next_cursor: "same" }),
  );
  await assert.rejects(run({ mode: "cursor" }), /Repeated next/);
  const controller = new AbortController();
  await assert.rejects(
    run(
      { mode: "page" },
      { signal: controller.signal, onProgress: () => controller.abort() },
    ),
    /canceled/i,
  );
  await assert.rejects(
    paginate({ url, pagination: { mode: "page" } }, async () => ({
      data: [],
      diagnostics: { bytes: 32000001 },
    })),
    /32 MB/,
  );
  await assert.rejects(
    run({ mode: "page" }, { budget: { requests: 100, bytes: 0, rows: 0 } }),
    /100 requests/,
  );
});
