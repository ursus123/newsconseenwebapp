import { test } from "node:test";
import assert from "node:assert/strict";
import { connectionList, fetchConnection } from "./apiExtraction.js";
import { pipeline, step, serializePipeline } from "./etlGraph.js";
import { executePipeline } from "./pipelineExecution.js";
const config = {
  url: "https://example.org/search?existing=yes",
  headers: { Authorization: "Bearer test-marker" },
  params: { q: "abc" },
};
const notebooks = {
  saved: {
    name: "Saved API",
    id: "saved",
    type: "api",
    connected: true,
    cells: [
      { id: "one", type: "api_config", source: JSON.stringify(config) },
      {
        id: "two",
        type: "api_config",
        source: JSON.stringify({ ...config, method: "POST" }),
      },
    ],
  },
};
test("list only connected API cells and keep request metadata local", () => {
  const list = connectionList({
    ...notebooks,
    draft: { ...notebooks.saved, connected: false },
  });
  assert.equal(list.length, 2);
  assert.equal(list[1].allowed, false);
  assert.ok(!JSON.stringify(list).includes("test-marker"));
});
test("GET uses the local configuration and requires confirmation", async (t) => {
  const [get, post] = connectionList(notebooks);
  const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url.searchParams.get("existing"), "yes");
    assert.equal(url.searchParams.get("q"), "abc");
    assert.equal(init.headers.Authorization, "Bearer test-marker");
    return Response.json({ items: [{ id: 4 }] });
  });
  await assert.rejects(
    fetchConnection(post, notebooks, () => true),
    /GET/,
  );
  await assert.rejects(
    fetchConnection(get, notebooks, () => false),
    /canceled/,
  );
  assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(await fetchConnection(get, notebooks, () => true), [
    { id: 4 },
  ]);
});
test("two APIs keep distinct input data and work through pipeline serialization", async () => {
  const graph = pipeline("two", [
    ["api", { source: "api", apiTable: "countries" }],
    ["union"],
    ["report"],
  ]);
  const other = step(
    "api",
    { x: 0, y: 100 },
    { source: "api", apiTable: "exchange_rates" },
  );
  graph.nodes.push(other);
  graph.edges.push({
    source: other.id,
    target: graph.nodes[1].id,
    id: "other",
  });
  const out = await executePipeline(serializePipeline(graph), {
    read: async (key, id) => [{ id }],
  });
  assert.deepEqual(out.at(-1).rows, [
    { id: graph.nodes[0].id },
    { id: other.id },
  ]);
});
