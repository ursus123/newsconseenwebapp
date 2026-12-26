import test from "node:test";
import assert from "node:assert/strict";
import {
  pipeline,
  restorePipeline,
  orderedSteps,
  serializePipeline,
  canLink,
  linkError,
  connectedScript,
} from "./etlGraph.js";
test("legacy Python sources stay usable and protect direct raw outputs", () => {
  const graph = pipeline("source", [["pythonInput"], ["raw"]]);
  const [python] = graph.nodes;
  assert.equal(orderedSteps(graph)[0].kind, "pythonInput");
  assert.equal(connectedScript(python.data), "output = df.copy()");
  const custom = { ...python.data, script: "output = df.head()" };
  assert.equal(connectedScript(custom), custom.script);
  const [input] = pipeline("source", [["table"]]).nodes;
  graph.nodes.push(input);
  const link = { source: input.id, target: python.id };
  assert.match(linkError(graph, link), /raw/);
  graph.edges.push(link);
  assert.throws(() => orderedSteps(graph), /raw/);
});
test("both interactive and restored graphs reject duplicate or excess inputs", () => {
  const graph = pipeline("limits", [["table"], ["join"], ["report"]]);
  const join = graph.nodes[1];
  for (const expected of [true, false]) {
    const [input] = pipeline("source", [["table"]]).nodes;
    graph.nodes.push(input);
    const edge = { source: input.id, target: join.id };
    assert.equal(canLink(graph, edge), expected);
    graph.edges.push(edge);
  }
  assert.throws(() => orderedSteps(graph), /Too many/);
  graph.edges.pop();
  graph.edges.push(graph.edges[0]);
  assert.throws(() => orderedSteps(graph), /duplicate/);
});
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
