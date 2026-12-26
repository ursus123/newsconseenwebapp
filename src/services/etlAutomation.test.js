import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../../api/etl-worker.js";
import { pipeline } from "./etlGraph.js";
import { schedulePlan, jobFailure } from "./etlAutomation.js";

const env = {
  ETL_VAULT_GATEWAY: "a".repeat(48),
  VITE_SUPABASE_URL: "https://db.example",
};
async function run(graph, bindings = {}, fail = false) {
  const operations = [];
  await dispatch("ticket", env, async (url, init) => {
    if (url.hostname === "app.example") {
      assert.equal(init.headers.Authorization, "Bearer lease");
      assert.equal(init.headers["X-ETL-Step"], graph.nodes[0].id);
      return Response.json([{ id: 2 }]);
    }
    const { operation, token, item } = JSON.parse(init.body);
    operations.push({ operation, item });
    assert.equal(token, operation === "claim" ? "ticket" : "lease");
    if (operation === "claim")
      return Response.json({
        graph,
        bindings,
        lease: "lease",
        origin: "https://app.example",
        name: "daily",
        jobId: "job",
        versionId: "p",
      });
    if (operation === "table")
      return fail
        ? new Response(null, { status: 503 })
        : Response.json({ count: 2, data: [{ id: 1 }, { id: 2 }] });
    return Response.json({});
  });
  return operations;
}
test("worker filters and commits all destinations with lineage", async () => {
  const graph = pipeline("demo", [
    ["table", { source: "tasks" }],
    ["filter", { column: "id", operator: ">", value: "1" }],
    ["warehouse"],
  ]);
  const ops = await run(graph);
  assert.deepEqual(
    ops.map((x) => x.operation),
    ["claim", "table", "finish"],
  );
  const output = ops.at(-1).item.outputs[0][0];
  assert.deepEqual(output.records, [{ id: 2 }]);
  assert.equal(output.definition.provenance.automation.versionId, "p");
  const failure = (await run(graph, {}, true)).at(-1);
  assert.equal(failure.operation, "fail");
  assert.equal(failure.item.retry, true);
});
test("scheduled API uses the leased server transport", async () => {
  const graph = pipeline("demo", [
    ["api", { source: "api", notebookId: "n" }],
    ["report"],
  ]);
  const ops = await run(graph, {
    [graph.nodes[0].id]: {
      url: "https://example.org/data",
      execution: "server",
      publicRequest: true,
    },
  });
  assert.equal(ops.at(-1).operation, "finish", JSON.stringify(ops));
});
test("interactive writes and private settings stay out of schedules", () => {
  assert.throws(() =>
    schedulePlan(
      pipeline("demo", [["table", { source: "tasks" }], ["products"]]),
    ),
  );
  assert.throws(() =>
    schedulePlan(
      pipeline("demo", [["api", { notebookId: "n" }], ["warehouse"]]),
      () => ({
        url: "https://example.org/?token=value",
        execution: "server",
        publicRequest: true,
      }),
    ),
  );
  assert.doesNotMatch(jobFailure(Error("HTTP 401 private")).error, /private/);
});
