import { test } from "node:test";
import assert from "node:assert/strict";
import { project, inspect, defaultPath, childPath } from "./apiMapping.js";
import { fetchConnection, executeRequest } from "./apiExtraction.js";
import { executePipeline } from "./pipelineExecution.js";
import { pipeline, serializePipeline } from "./etlGraph.js";

const response = {
  data: {
    attributes: {
      publisher: "Harvard",
      titles: [{ title: "US President" }],
      dates: [{ y: 2020 }, { y: 2024 }],
    },
  },
};
test("nested object, array, child paths, types and rename", () => {
  const path = ["data", "attributes"];
  const { fields } = inspect(response, path);
  assert.equal(fields.find((f) => f.name === "titles").type, "array");
  assert.deepEqual(
    project(response, {
      path,
      columns: [{ path: ["publisher"], name: "Source" }],
    }),
    [{ Source: "Harvard" }],
  );
  const dates = childPath(response, path, ["dates"]);
  assert.equal(inspect(response, dates).count, 2);
  assert.deepEqual(defaultPath({ results: [1] }), ["results"]);
  const sample = { results: [{ nested: [{ n: 1 }] }] };
  assert.deepEqual(childPath(sample, ["results"], ["nested"]), [
    "results",
    null,
    "nested",
  ]);
  assert.deepEqual(
    project(sample, {
      path: ["results", null, "nested"],
      columns: [{ path: ["n"], name: "count" }],
    }),
    [{ count: 1 }],
  );
});
test("invalid mapping and row overflow", () => {
  const c = { path: ["x"], name: "v" };
  assert.throws(
    () => project([{ x: 1 }], { path: [], columns: [c, c] }),
    /unique/,
  );
  assert.throws(() => project(response, { path: [], columns: [c] }), /missing/);
  assert.throws(
    () => project(Array(50001).fill({ x: 1 }), { path: [], columns: [c] }),
    /50,000/,
  );
  assert.equal(
    project(Array(50001).fill({ x: 1 }), { path: [], columns: [c] }, 100)
      .length,
    100,
  );
});
test("API mapping survives saving and drives the next filter", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(response));
  const data = {
    source: "api",
    notebookId: "a",
    cellId: "b",
    apiMapping: {
      path: ["data", "attributes", "dates"],
      columns: [{ name: "year", path: ["y"] }],
    },
  };
  const g = serializePipeline(
    pipeline("test", [
      ["api", data],
      ["filter", { column: "year", operator: "=", value: "2024" }],
      ["warehouse"],
    ]),
  );
  const client = {
    a: {
      type: "api",
      id: "a",
      connected: true,
      cells: [
        {
          id: "b",
          type: "api_config",
          source: JSON.stringify({ url: "https://example.org" }),
        },
      ],
    },
  };
  const out = await executePipeline(g, {
    read: () => fetchConnection(g.nodes[0].data, client, () => true),
  });
  assert.deepEqual(out.at(-1).rows, [{ year: 2024 }]);
});
test("POST requires confirmation and carries options and diagnostics", async (t) => {
  const options = {
    url: "https://example.org",
    method: "POST",
    headers: { "X-Version": "2" },
    params: { q: "ok" },
    body: { q: 1 },
  };
  const mock = t.mock.method(globalThis, "fetch", async (url, req) => {
    assert.equal(url, "/api/etl");
    const body = JSON.parse(req.body);
    assert.equal(body.url, "https://example.org/?q=ok");
    assert.deepEqual(body.body, options.body);
    assert.deepEqual(body.headers, options.headers);
    return Response.json(response, { headers: { "X-ETL-Status": "201" } });
  });
  await assert.rejects(
    executeRequest(options, true, () => false),
    /canceled/,
  );
  assert.equal(mock.mock.callCount(), 0);
  const { diagnostics } = await executeRequest(
    options,
    true,
    () => true,
    async () => "session",
  );
  assert.equal(diagnostics.status, "201");
});

import { simplifyNames } from "./apiMapping.js";
import { privateSettings } from "./apiExtraction.js";
test("simplified field names are unique and preserve the source path", () => {
  const original = [
    ["shipping", "orderID"],
    ["billing", "orderId"],
    ["dimensions", "item Weight"],
    ["postal_code"],
    ["constructor"],
    ["value"],
  ].map((path) => ({ path, name: path.join(".") }));
  const simplified = simplifyNames(original);
  assert.deepEqual(
    simplified.map((c) => c.name),
    [
      "order_id",
      "order_id_2",
      "item_weight",
      "postal_code",
      "constructor_2",
      "value",
    ],
  );
  assert.deepEqual(simplified[0].path, original[0].path);
  assert.equal(original[0].name, "shipping.orderID");
});
test("legacy connections with protected fields cannot be copied as public requests", () => {
  const url = "https://example.org/data";
  for (const config of [
    { url: url + "?api_key=value" },
    { url, params: { token: "xyz" } },
    { url, headers: { Authorization: "masked" } },
    { url, headers: { "X-Custom": "private" } },
  ])
    assert.equal(privateSettings(config), true);
  assert.equal(
    privateSettings({ url, headers: { Accept: "application/json" } }),
    false,
  );
});
