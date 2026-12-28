import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scopeOf,
  readLocal,
  writeLocal,
  mergeDraft,
  workspaceAnswer,
  recentAfter,
  verificationStatus,
  draftForStorage,
} from "./core.js";
import { pipeline } from "../services/etlGraph.js";
test("draft keys isolate tenants, actors and roles", () => {
  const u = { id: "a", company_id: "b", role: "admin" };
  assert.equal(scopeOf({ id: "a" }), null);
  for (const patch of [
    { id: "other" },
    { company_id: "other" },
    { role: "staff" },
  ])
    assert.notEqual(scopeOf(u), scopeOf({ ...u, ...patch }));
  assert.equal(readLocal(scopeOf(u), "missing", 42), 42);
  assert.equal(writeLocal(scopeOf(u), "x", []), false);
});
test("preview data and explicit private values never become recoverable graph state", () => {
  const graph = pipeline("test", [
    ["snapshot", { source: "id" }],
    ["warehouse"],
  ]);
  graph.nodes[0].selected = true;
  assert.equal(
    draftForStorage(pipeline("FEC", [["api", { notebookId: "n", params: {} }]]))
      .nodes[0].data.notebookId,
    "n",
  );
  assert.equal(draftForStorage(graph).nodes[0].selected, undefined);
  graph.nodes[0].data.headers = {};
  assert.throws(() => draftForStorage(graph));
});
test("a newer remote draft cannot overwrite pending edits", () => {
  const remote = { graph: { name: "remote" }, revision: 3 };
  const local = { graph: { name: "mine" }, revision: 2, dirty: true };
  assert.deepEqual(mergeDraft(local, remote), { local, conflict: remote });
  assert.equal(
    mergeDraft({ ...local, dirty: false }, remote).local.graph.name,
    "remote",
  );
  assert.equal(mergeDraft(null, remote).local.dirty, false);
});
test("opening a snapshot preserves verification and last use, failures stay visible", () => {
  const items = ["used", "verified", "opened", "failed"].reduce(
    (list, action, i) =>
      recentAfter(list, {
        page: "ETL",
        resourceId: "s",
        action,
        at: String(i + 1),
      }),
    [],
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].used, "1");
  assert.equal(items[0].verified, "2");
  assert.match(verificationStatus(items[0]), /failed/);
});
test("guided answers distinguish recorded evidence and next steps", () => {
  const c = {
    page: "ETL",
    tab: "Data Warehouse",
    rows: 51,
    evidence: "No recorded verification",
    guide: "Check totals.",
  };
  assert.match(
    workspaceAnswer("Where did we stop?", c),
    /51 rows.*No recorded verification.*Check totals/,
  );
  assert.equal(workspaceAnswer("Where did we stop?", null), "");
  assert.equal(workspaceAnswer("Run the pipeline", c), "");
});
