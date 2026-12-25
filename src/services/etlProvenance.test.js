import { test } from "node:test";
import assert from "node:assert/strict";
import { pipeline, step } from "./etlGraph.js";
import { executePipeline } from "./pipelineExecution.js";
import {
  apiEvidence,
  fileEvidence,
  markDownload,
  rowsHash,
  savedEvidence,
  snapshotEvidence,
} from "./etlProvenance.js";
import { snapshotInsert, readSnapshot } from "./etlBatches.js";
test("separate output branches keep only their own ancestors and a common run ID", async () => {
  const graph = pipeline("Election", [
    ["table", { source: "tasks" }],
    ["filter", { column: "id", operator: ">", value: "1" }],
    ["warehouse"],
  ]);
  const source = step("table", {}, { source: "products" }),
    report = step("report", {});
  graph.nodes.push(source, report);
  graph.edges.push({ source: source.id, target: report.id });
  const run = () =>
    executePipeline(graph, { read: async () => [{ id: 1 }, { id: 2 }] });
  const results = await run();
  const [warehouse, other] = results
    .filter((r) => r.output)
    .map((r) => r.provenance);
  assert.equal(warehouse.runId, other.runId);
  assert.notEqual(warehouse.runId, (await run())[0].provenance.runId);
  assert.deepEqual(
    warehouse.steps.map((s) => s.kind),
    ["table", "filter", "warehouse"],
  );
  assert.deepEqual(
    other.steps.map((s) => s.kind),
    ["table", "report"],
  );
  assert.deepEqual(
    warehouse.steps.map((s) => s.rows),
    [2, 1, 1],
  );
  assert.equal(warehouse.steps.at(-1).sha256, await rowsHash([{ id: 2 }]));
});
test("a shared input appears once and both union edges survive", async () => {
  const g = pipeline("Union", [
    ["table"],
    ["filter", { column: "id", operator: "=", value: "1" }],
    ["union"],
    ["warehouse"],
  ]);
  const branch = step(
    "filter",
    {},
    { column: "id", operator: "=", value: "2" },
  );
  g.nodes.push(branch);
  g.edges.push(
    { source: g.nodes[0].id, target: branch.id },
    { source: branch.id, target: g.nodes[2].id },
  );
  const run = await executePipeline(g, {
    read: async () => [{ id: 1 }, { id: 2 }],
  });
  const { steps } = run.at(-1).provenance;
  assert.equal(steps.length, 5);
  assert.deepEqual(steps[3].inputRows, [1, 1]);
  assert.deepEqual(steps[3].parents, [g.nodes[1].id, branch.id]);
});
test("API metadata preserves provider references and excludes credentials, raw rows, request details and chain values", () => {
  const secret = "never-export";
  const result = {
    responses: [
      {
        diagnostics: {
          method: "GET",
          authentication: "Saved credential",
          status: 200,
          host: "api.datacite.org",
          pages: 3,
          bytes: 132,
          etag: secret,
          url: "https://api.datacite.org/?key=" + secret,
        },
        data: {
          data: {
            type: "dois",
            attributes: {
              doi: "10.7910/DVN/42MVDX",
              titles: [{ title: "Election results" }],
              publisher: "Harvard Dataverse",
              rightsList: [{ rights: "CC0" }],
              xml: secret,
            },
          },
        },
        values: { token: secret },
      },
      {
        diagnostics: { host: "example.org" },
        file: { name: "results.csv", sha256: "abc", blob: secret },
      },
    ],
  };
  const records = apiEvidence(result, {
    credentialId: secret,
    apiMapping: { path: ["data", "items"], columns: [{ name: secret }] },
  });
  assert.equal(records[0].doi, "10.7910/DVN/42MVDX");
  assert.equal(records[0].path, "$.data.items");
  assert.equal(records[0].pages, 3);
  assert.equal(records[0].license, "CC0");
  assert.equal(records[1].sha256, "abc");
  assert.ok(!JSON.stringify(records).includes(secret));
});
test("checksums handle jsonb key order but detect data and row order changes", async () => {
  const hash = await rowsHash([{ b: { x: 2, a: 3 }, a: null }, { z: 1 }]);
  assert.equal(
    hash,
    await rowsHash([{ a: null, b: { a: 3, x: 2 } }, { z: 1 }]),
  );
  assert.notEqual(
    hash,
    await rowsHash([{ a: null, b: { a: 3, x: 5 } }, { z: 1 }]),
  );
  assert.notEqual(
    hash,
    await rowsHash([{ z: 1 }, { b: { x: 2, a: 3 }, a: null }]),
  );
});
test("additional notebook tables and script hashes are recorded without code or logs", async () => {
  const graph = pipeline("Linked", [
    ["table", { source: "tasks" }],
    ["Python", { join: "tasks", notebookId: "local" }],
    ["report"],
  ]);
  const result = await executePipeline(graph, {
    read: async () => [{ id: 2 }],
    resolveNotebook: () => "private-script",
    notebook: async ({ source }) => ({
      rows: source,
      print_output: "private-log",
    }),
  });
  const p = result.at(-1).provenance;
  assert.equal(p.steps[1].reads[0].cached, true);
  assert.equal(p.steps[1].scriptHashes[0].length, 64);
  assert.ok(!JSON.stringify(p).includes("private-"));
});
test("web attachments, saved batches and downstream snapshots keep source evidence", async () => {
  const file = markDownload(new File(["abc"], "demo.csv"), {
    host: "example.org",
    table: 2,
  });
  const meta = await fileEvidence(file);
  assert.equal(meta.host, "example.org");
  assert.equal(meta.type, "Web");
  assert.equal(
    meta.sha256,
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  const g = pipeline("batch", [["web"], ["raw"]]);
  const output = (
    await executePipeline(g, {
      read: async (key, id, input, capture) => {
        capture(meta);
        return Array.from({ length: 2001 }, (_, id) => ({ id }));
      },
    })
  ).at(-1);
  const [root, ...parts] = snapshotInsert({
    kind: "raw",
    company_id: "one",
    definition: { provenance: output.provenance },
    records: output.rows,
  });
  assert.equal(parts[0].definition.provenance, undefined);
  const restored = await readSnapshot(root, async () => parts.reverse());
  assert.equal(savedEvidence(restored).batches, 3);
  assert.equal(snapshotEvidence(restored).runId, output.provenance.runId);
  assert.equal(
    await rowsHash(restored.records),
    output.provenance.steps.at(-1).sha256,
  );
  assert.equal(savedEvidence({ id: "legacy" }).provenance, undefined);
});
