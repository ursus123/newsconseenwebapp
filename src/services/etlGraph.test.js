import test from "node:test";
import assert from "node:assert/strict";
import {
  pipeline,
  restorePipeline,
  orderedSteps,
  serializePipeline,
  canLink,
} from "./etlGraph.js";
test("old pipeline becomes a connected diagram and keeps its script and filters", () => {
  const graph = restorePipeline({
    source: "products",
    name: "sample",
    unique: "id",
    mode: "Python",
    script: "output=df",
    destination: "report",
  });
  graph.nodes.reverse();
  graph.nodes[0].selected = true;
  graph.nodes[0].measured = { width: 200 };
  const saved = serializePipeline(graph);
  assert.equal(saved.nodes[0].selected, undefined);
  assert.equal(saved.nodes[0].measured, undefined);
  const result = orderedSteps(saved);
  assert.deepEqual(
    result.map((s) => s.kind),
    ["table", "Visual", "Python", "report"],
  );
  assert.equal(result[2].script, "output=df");
  assert.equal(result[1].unique, "id");
});
test("reject disconnected blocks, cycles and transformed raw loads", () => {
  const graph = pipeline("test", [["table"], ["SQL"], ["Python"], ["raw"]]);
  const [a, b, c] = graph.nodes;
  assert.throws(() => orderedSteps(graph), /raw/);
  graph.edges = graph.edges.slice(1, 2);
  assert.throws(() => orderedSteps(graph), /Connect/);
  assert.equal(canLink(graph, { source: a.id, target: b.id }), true);
  assert.equal(canLink(graph, { source: c.id, target: b.id }), false);
  assert.equal(canLink(graph, { source: b.id, target: a.id }), false);
  assert.equal(canLink(graph, { source: a.id, target: c.id }), true);
});
