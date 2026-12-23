import { test } from "node:test";
import assert from "node:assert/strict";
import { pipeline, legacyPipeline, step, canLink } from "./etlGraph.js";
import { executePipeline } from "./pipelineExecution.js";
test("review original drafts without sharing connection URLs or replacing the original", async () => {
  const legacy = {
    name: "old",
    nodes: [
      { type: "connector", config: { url: "private", connector: "MySQL" } },
      {
        type: "filter",
        config: { column: "total", operator: ">", value: "2" },
      },
      { type: "alert", config: { recipient: "me" } },
    ],
  };
  const graph = legacyPipeline(legacy);
  assert.equal(JSON.stringify(graph).includes("private"), false);
  assert.equal(legacy.nodes[0].config.url, "private");
  graph.nodes[0].data.source = "tasks";
  await assert.rejects(executePipeline(graph, {}), /design-only/);
  const results = await executePipeline(graph, {
    stop: graph.nodes[1].id,
    read: async () => [{ total: 2 }, { total: 9 }],
  });
  assert.deepEqual(results.at(-1).rows, [{ total: 9 }]);
});
test("two sources, shared transform and independently reviewable outputs", async () => {
  const g = pipeline("test", [
    ["table"],
    ["union"],
    ["validate", { fields: "id" }],
    ["report"],
  ]);
  const input = step("table", {}, { source: "tasks" }),
    output = step("warehouse", {});
  g.nodes.push(input, output);
  g.edges.push(
    { source: input.id, target: g.nodes[1].id },
    { source: g.nodes[2].id, target: output.id },
  );
  assert.equal(
    canLink(g, { source: g.nodes[0].id, target: g.nodes[1].id }),
    false,
  );
  let times = 0;
  const results = await executePipeline(g, {
    read: async (key) => {
      times++;
      return [{ id: key }];
    },
  });
  assert.equal(times, 2);
  assert.deepEqual(
    results.filter((r) => r.output).map((r) => r.kind),
    ["report", "warehouse"],
  );
  assert.deepEqual(results.at(-1).rows, [{ id: "products" }, { id: "tasks" }]);
  await assert.rejects(
    executePipeline(g, { read: async () => [{ x: 1 }] }),
    /required/,
  );
});
test("linked notebook resolves at preview time", async () => {
  const g = pipeline("test", [
    ["table"],
    ["Python", { notebookId: "local" }],
    ["warehouse"],
  ]);
  const input = {
    read: async () => [{ a: 12 }],
    notebook: async (tables, script) => ({ rows: [{ script }] }),
  };
  await assert.rejects(
    executePipeline(g, { ...input, resolveNotebook: () => null }),
    /linked notebook/,
  );
  assert.equal(
    (
      await executePipeline(g, { ...input, resolveNotebook: () => "latest" })
    ).at(-1).rows[0].script,
    "latest",
  );
});
