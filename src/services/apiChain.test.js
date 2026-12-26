import { test } from "node:test";
import assert from "node:assert/strict";
import { planned, resolveInput, mapSeries, requestSeries } from "./apiChain.js";
import { executePipeline } from "./pipelineExecution.js";
import { pipeline, serializePipeline, canLink, plan } from "./etlGraph.js";
import { fetchConnection } from "./apiExtraction.js";

test("resolve nested and mapped fields with path encoding and typed JSON", () => {
  const { resolved, values } = resolveInput(
    {
      url: "https://example.org/v1/{{file.id}}?q={{title}}",
      params: { year: "{{year}}" },
      method: "POST",
      body: { id: "{{file.id}}", foo: ["{{ready}}", "n={{year}}"] },
    },
    { file: { id: 7 }, title: "a/b & c", year: 2024, ready: false },
  );
  assert.equal(resolved.url, "https://example.org/v1/7?q=a%2Fb%20%26%20c");
  assert.equal(resolved.params.year, "2024");
  assert.deepEqual(resolved.body, { id: 7, foo: [false, "n=2024"] });
  assert.equal(values["file.id"], 7);
  assert.equal(
    resolveInput({ params: { q: "{{data.id}}" } }, { "data.id": 42 }).resolved
      .params.q,
    "42",
  );
});
test("invalid bindings, protected locations and oversized runs fail before sending", async () => {
  const url = "https://example.org/{{id}}";
  const config = { url };
  for (const item of [
    { url: "https://{{id}}.example.org/" },
    { url, headers: { "X-Version": "{{id}}" } },
    { url: "https://example.org" },
  ])
    assert.throws(() => resolveInput(item, { id: 7 }));
  assert.throws(
    () => planned(config, Array(21).fill({ id: "ok" }), "all"),
    /20/,
  );
  assert.throws(
    () => planned({ ...config, method: "POST" }, [{ id: 1 }], "all"),
    /POST/,
  );
  assert.throws(() => planned(config, [{ id: ".." }]), /segment/);
  let count = 0;
  const send = () => count++;
  await assert.rejects(
    requestSeries(config, [{ id: 1 }, { id: null }], "all", () => true, send),
    /row 2/,
  );
  await assert.rejects(
    requestSeries(config, null, "first", () => true, send),
    /Connect/,
  );
  await assert.rejects(
    requestSeries(config, [{ id: 1 }], "first", () => false, send),
    /canceled/,
  );
  assert.equal(count, 0);
});
test("multiple GET responses use one mapping, preserve order and expose inputs", async () => {
  const cfg = { params: { city: "{{city}}" } };
  const rows = [{ city: "Tokyo" }, { city: "Nairobi" }];
  const run = (mode) =>
    requestSeries(
      cfg,
      rows,
      mode,
      () => true,
      async (input) => ({ data: { results: [{ name: input.params.city }] } }),
      "Example",
    );
  const result = await run("all");
  assert.equal(result.responses[1].values.city, "Nairobi");
  assert.deepEqual(
    mapSeries(result, {
      path: ["results"],
      columns: [{ name: "city", path: ["name"] }],
    }),
    rows,
  );
  assert.equal((await run("first")).responses.length, 1);
});
test("one incoming edge per API and no cycles or destination inputs", () => {
  const g = pipeline("test", [
    ["api", { source: "api" }],
    ["api", { source: "api" }],
    ["warehouse"],
  ]);
  const [a, b, c] = g.nodes.map((n) => n.id);
  assert.equal(canLink({ ...g, edges: [] }, { source: a, target: b }), true);
  for (const [source, target] of [
    [b, a],
    [a, b],
    [c, a],
    [b, b],
  ])
    assert.equal(canLink(g, { source, target }), false);
  assert.throws(
    () => plan({ ...g, edges: [...g.edges, { source: b, target: a }] }),
    /loop/,
  );
});
test("saved chain reruns upstream and passes fresh mapped results to the destination", async (t) => {
  const first = {
    source: "api",
    notebookId: "files",
    cellId: "a",
    apiMapping: {
      path: ["items"],
      columns: [{ path: ["dataFile", "id"], name: "file_id" }],
    },
  };
  const graph = serializePipeline(
    pipeline("test", [
      ["api", first],
      [
        "api",
        { source: "api", notebookId: "lookup", cellId: "a", inputMode: "all" },
      ],
      ["warehouse"],
    ]),
  );
  const notebooks = Object.fromEntries(
    ["files", "lookup"].map((id) => [
      id,
      {
        id,
        type: "api",
        name: id,
        connected: true,
        cells: [
          {
            type: "api_config",
            id: "a",
            source: JSON.stringify({
              url:
                "https://example.org/" +
                (id === "files" ? "list" : "file/{{file_id}}"),
            }),
          },
        ],
      },
    ]),
  );
  let calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url.pathname);
    return Response.json(
      url.pathname === "/list"
        ? { items: [{ dataFile: { id: 5 } }, { dataFile: { id: 9 } }] }
        : [{ value: url.pathname }],
    );
  });
  const read = (key, id, input) =>
    fetchConnection(
      graph.nodes.find((n) => n.id === id).data,
      notebooks,
      () => true,
      undefined,
      undefined,
      input,
    );
  const result = await executePipeline(graph, { read });
  assert.deepEqual(calls, ["/list", "/file/5", "/file/9"]);
  assert.deepEqual(result.at(-1).rows, [
    { value: "/file/5" },
    { value: "/file/9" },
  ]);
  assert.ok(!JSON.stringify(graph).includes("https://"));
});
