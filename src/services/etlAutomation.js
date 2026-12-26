import { plan, stage } from "./etlGraph.js";
import { executePipeline } from "./pipelineExecution.js";
import { executeRequest, privateSettings } from "./apiExtraction.js";
import { requestSeries, mapSeries } from "./apiChain.js";
import { snapshotEvidence, apiEvidence } from "./etlProvenance.js";
import { snapshotInsert, readSnapshot, readTable } from "./etlBatches.js";

const tables = [
  "products",
  "persons",
  "tasks",
  "transactions",
  "addresses",
  "enterprises",
];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function notebookBinding(data, notebooks) {
  const notebook = notebooks[data.notebookId];
  const cell =
    notebook?.connected &&
    notebook.cells.find((c) => c.id === data.cellId && c.type === "api_config");
  if (!cell)
    throw Error("Reconnect the custom API on this device before scheduling.");
  try {
    return JSON.parse(cell.source);
  } catch {
    throw Error("Repair the API settings in Pipeline Builder.");
  }
}
function apiBinding(config) {
  if (
    !config ||
    config.execution !== "server" ||
    config.publicRequest !== true ||
    (config.method || "GET") !== "GET" ||
    config.body != null
  )
    throw Error(
      "Choose a custom GET API, test it on the Newsconseen server and save the connection.",
    );
  const url = new URL(config.url);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.host.includes("{") ||
    privateSettings(config) ||
    Object.keys(config.headers || {}).some(
      (k) => !/^accept(-language)?$/i.test(k),
    )
  )
    throw Error(
      "Use a public HTTPS request, Accept headers and saved credentials only.",
    );
  if (config.credentialId && !uuid.test(config.credentialId))
    throw Error("Choose a saved credential.");
  const {
    params,
    headers,
    responseFormat,
    fileOptions,
    pagination,
    credentialId,
  } = config;
  return {
    url: config.url,
    params,
    headers,
    responseFormat,
    fileOptions,
    pagination,
    credentialId,
    execution: "server",
    publicRequest: true,
    method: "GET",
  };
}

// Used before saving a schedule and again inside the worker. Only this allowlist
// may run without an interactive desktop or per-run approval.
export function schedulePlan(graph, resolve) {
  const order = plan(graph);
  const bindings = Object.create(null),
    inputs = [],
    outputs = [];
  for (const { id, data, incoming } of order) {
    const { kind, source } = data;
    if (kind === "products")
      throw Error(
        "Product changes require manual approval. Use a warehouse or report output.",
      );
    if (stage(kind) === "destination") {
      if (!["warehouse", "raw", "report"].includes(kind))
        throw Error("Use a warehouse, raw or report output.");
      outputs.push(kind);
    } else if (kind === "api") {
      if (!uuid.test(id) || !data.notebookId)
        throw Error(
          "Use a custom server GET connection for scheduled API reads.",
        );
      const binding = apiBinding(resolve(data, id));
      if (
        incoming.length &&
        (!bindings[incoming[0]] || bindings[incoming[0]].credentialId)
      )
        throw Error(
          "Only a public API can supply values to another scheduled request.",
        );
      bindings[id] = binding;
      inputs.push({
        type: "API",
        name: new URL(binding.url).hostname,
        secured: !!binding.credentialId,
        chained: !!incoming.length,
      });
    } else if (kind === "table" && tables.includes(source))
      inputs.push({ type: "Table", name: source });
    else if (
      ["warehouseInput", "snapshot", "connector", "database"].includes(kind) &&
      uuid.test(source)
    )
      inputs.push({ type: "Snapshot", name: data.caption || source });
    else if (!["filter", "Visual", "validate", "union"].includes(kind))
      throw Error(
        ["file", "web", "connector", "database"].includes(kind)
          ? "Save this input as a snapshot or use a server GET connection first."
          : "This step needs the interactive notebook runtime. Use Filter, Union, Validate or visual cleanup for scheduled runs.",
      );
    if (data.filter)
      throw Error(
        "Replace SQL pre-filters with Filter steps for scheduled runs.",
      );
  }
  if (!outputs.length || outputs.length > 10)
    throw Error("Connect between 1 and 10 load destinations.");
  return { bindings, inputs, outputs };
}
export async function runScheduledJob(job, call, transport) {
  const { graph } = job;
  const { bindings } = schedulePlan(graph, (_, id) => job.bindings[id]);
  const snapshots = (ids) => call("snapshot", { ids });
  const results = await executePipeline(graph, {
    read: async (key, id, input, capture) => {
      if (key === "api") {
        const data = graph.nodes.find((n) => n.id === id).data;
        const result = await requestSeries(
          bindings[id],
          input,
          data.inputMode,
          () => true,
          (request, confirm, budget) =>
            executeRequest(
              request,
              true,
              confirm,
              async () => job.lease,
              "scheduled API",
              { budget, transport: (path, init) => transport(id, path, init) },
            ),
          "scheduled provider",
        );
        apiEvidence(result, data).forEach(capture);
        return mapSeries(result, data.apiMapping);
      }
      if (tables.includes(key)) {
        capture({ type: "Workspace table", name: key });
        return readTable((offset) => call("table", { name: key, offset }));
      }
      const [root] = await snapshots([key]);
      if (!root || root.id !== key) throw Error("Source snapshot missing.");
      const value = await readSnapshot(root, snapshots);
      capture(snapshotEvidence(value));
      return value.records;
    },
  });
  const outputs = results
    .filter((r) => r.output)
    .map((r, i) => {
      const provenance = {
        ...r.provenance,
        automation: {
          name: job.name,
          jobId: job.jobId,
          versionId: job.versionId,
          trigger: job.trigger,
        },
      };
      const insert = snapshotInsert({
        name: job.name + " / " + r.kind + " " + (i + 1),
        kind: r.kind,
        source: "Scheduled / " + job.name,
        definition: { provenance },
        records: r.rows,
      });
      return Array.isArray(insert)
        ? insert
        : [{ ...insert, id: crypto.randomUUID() }];
    });
  return call("finish", { outputs });
}

// Error text can include inputs, request parameters or provider response data.
export function jobFailure(err) {
  const message = String(err?.message || "");
  const step = message.match(/^Step (\d+) /)?.[1];
  const prefix = step ? "Step " + step + ". " : "";
  const status = message.match(/HTTP (\d{3})/)?.[1];
  if (/credential|access|401|403/i.test(message))
    return {
      retry: false,
      error:
        prefix +
        "Access denied. Check the saved credential and provider permissions.",
    };
  if (
    /timed out|timeout|unavailable|fetch failed|aborted|429|HTTP 5\d\d/i.test(
      message,
    )
  )
    return {
      retry: true,
      error:
        prefix +
        "Temporary service failure" +
        (status ? " (HTTP " + status + ")" : "") +
        ".",
    };
  return {
    retry: false,
    error:
      prefix +
      (/missing required|No rows|column|schema|records path/i.test(message)
        ? "Data validation failed. Preview the source and check the mapping."
        : status
          ? "Provider returned HTTP " + status + "."
          : "Run failed. Check the saved version and preview its steps."),
  };
}
