import { stage } from "./etlGraph.js";
import { displayPath } from "./apiMapping.js";

const webDownloads = new WeakMap();
export function markDownload(file, origin) {
  webDownloads.set(file, origin);
  return file;
}
export async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
const encoder = new TextEncoder();
export function codeHash(text) {
  return sha256(encoder.encode(text));
}

// PostgreSQL jsonb can reorder object properties. Preserve record and array order.
export function rowsHash(rows) {
  const json = JSON.stringify(rows, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
  return codeHash(json);
}
function label(v) {
  if (typeof v !== "string") return undefined;
  return v.replace(/https?:\/\/[^\s]+/gi, "[URL omitted]").slice(0, 180);
}
export async function fileEvidence(file, sheet) {
  const web = webDownloads.get(file);
  return {
    type: web ? "Web" : "File",
    host: web?.host,
    receivedAt: web?.receivedAt,
    table: web?.table,
    file: label(file.name),
    bytes: file.size,
    sheet: label(sheet) || undefined,
    sha256: await sha256(await file.arrayBuffer()),
  };
}
function citation(data) {
  const record = data?.data;
  const attrs = record?.type === "dois" ? record.attributes : null;
  const doi =
    attrs?.doi ??
    (typeof record?.persistentId === "string"
      ? record.persistentId.replace(/^doi:/i, "")
      : undefined);
  if (
    typeof doi !== "string" ||
    !/^10\.\d{4,9}\/[a-z0-9._;/():-]{1,160}$/i.test(doi)
  )
    return {};
  const version = record.latestVersion || record;
  return {
    doi,
    dataset: label(attrs?.titles?.[0]?.title),
    organization: label(
      attrs?.creators?.[0]?.nameType === "Organizational"
        ? attrs.creators[0].name
        : undefined,
    ),
    publisher: label(attrs?.publisher?.name ?? attrs?.publisher),
    license: label(attrs?.rightsList?.[0]?.rights ?? version.license?.name),
    version:
      label(attrs?.version) ??
      (Number.isInteger(version.versionNumber)
        ? String(version.versionNumber) +
          "." +
          (Number(version.versionMinorNumber) || 0)
        : undefined),
  };
}

// Copy only known response metadata. Never spread request options, raw payloads or chain values.
export function apiEvidence(result, binding) {
  return (result.responses || [result]).map((part) => {
    const d = part.diagnostics || {},
      f = part.file;
    const path = binding.apiMapping?.path ?? part.recordsPath;
    return {
      type: "API",
      provider: label(binding.providerName || binding.apiTable),
      host: d.host,
      method: d.method,
      execution: d.mode,
      receivedAt: d.receivedAt,
      authenticated: !!d.authentication,
      status: d.status,
      bytes: d.bytes,
      pages: d.pages,
      records: d.recordCount,
      path: path ? displayPath(path).slice(0, 300) : undefined,
      selectedColumns: binding.apiMapping?.columns?.length,
      file: label(f?.name),
      headerRow: f?.headerRow,
      firstRow: f?.firstRow,
      lastRow: f?.lastRow,
      sheet: f?.book ? label(f.selected) : undefined,
      sha256: f?.sha256,
      ...citation(part.data),
    };
  });
}
export function snapshotEvidence(asset) {
  return {
    type: "Snapshot",
    snapshotId: asset.id,
    name: label(asset.name),
    kind: asset.kind,
    savedAt: asset.created_at,
    runId: asset.definition?.provenance?.runId,
  };
}
export function createRun(name) {
  return {
    version: 1,
    runId: crypto.randomUUID(),
    pipeline: label(name),
    startedAt: new Date().toISOString(),
  };
}
const actions = {
  Python: "Python notebook",
  pythonInput: "Python notebook",
  SQL: "SQL",
  Visual: "Filter and deduplicate",
  filter: "Filter",
  aggregate: "Aggregate",
  validate: "Validate",
  rename: "Select and rename",
  union: "Union",
  join: "Join",
  api: "API",
  table: "App or master table",
  warehouse: "Data Warehouse",
  warehouseInput: "Data Warehouse",
  file: "File",
  web: "Web",
  connector: "Connector",
  database: "Database",
  snapshot: "Saved dataset",
  report: "Published report",
  raw: "Raw snapshot",
  products: "Product changes",
};
export async function traceStep({
  run,
  data,
  id,
  parents = [],
  reads = [],
  rows,
  startedAt,
  code = [],
}) {
  const kind = data.kind;
  const ancestors = new Map();
  for (const parent of parents)
    for (const step of parent.steps) ancestors.set(step.id, step);
  const input = parents.map((p) => p.steps.at(-1));
  const prior = input[0];
  const digest =
    stage(kind) === "destination" && kind !== "products" && prior
      ? prior.sha256
      : await rowsHash(rows);
  const entry = {
    id,
    kind,
    stage:
      ["pythonInput", "Python"].includes(kind) && !parents.length
        ? "source"
        : stage(kind),
    operation: actions[kind] || kind,
    label: label(data.alias || data.caption),
    parents: input.map((p) => p.id),
    inputRows: input.map((p) => p.rows),
    rows: rows.length,
    reads,
    startedAt,
    finishedAt: new Date().toISOString(),
    sha256: digest,
    scriptHashes: await Promise.all(code.map(codeHash)),
    ...(data.limit ? { limit: Number(data.limit) } : {}),
    ...(data.filter ? { filtered: true } : {}),
    ...(kind === "filter"
      ? { column: label(data.column), operator: data.operator }
      : {}),
    ...(kind === "join" ? { joinType: data.join_type } : {}),
    ...(kind === "validate" ? { required: label(data.fields) } : {}),
  };
  return { ...run, outputId: id, steps: [...ancestors.values(), entry] };
}

export function savedEvidence(item) {
  return {
    snapshotId: item.id,
    name: label(item.name),
    kind: item.kind,
    savedAt: item.created_at,
    author: item.author,
    batches: 1 + (item.definition?.batchIds?.length || 0),
    provenance: item.definition?.provenance,
  };
}
