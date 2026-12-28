import { serializePipeline } from "../services/etlGraph.js";

// Per-session, one-shot navigation. SQL never enters a URL or shared storage.
export function createQueryTransfer() {
  let pending;
  return {
    sendQuery(sql, title) {
      pending = typeof sql === "string" && sql.trim()
        ? { sql, title, expires: Date.now() + 60000 } : null;
    },
    takeQuery() {
      const item = pending;
      pending = null;
      if (item && item.expires > Date.now()) return item;
    },
  };
}

export function scopeOf(user) {
  if (!user?.id || !user.company_id) return null;
  return (
    "nc.workspace.v1." +
    JSON.stringify([user.company_id, user.id, user.role || ""])
  );
}
export function readLocal(scope, key, fallback) {
  if (!scope) return fallback;
  try {
    return JSON.parse(localStorage.getItem(scope + "/" + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function writeLocal(scope, key, value) {
  if (!scope) return false;
  try {
    if (value === undefined) localStorage.removeItem(scope + "/" + key);
    else localStorage.setItem(scope + "/" + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function recentAfter(items, event) {
  const key = (x) => x.page + "/" + (x.resourceId || "");
  const previous = items.find((x) => key(x) === key(event));
  const latest = { ...previous, ...event, [event.action]: event.at };
  return [latest, ...items.filter((x) => key(x) !== key(event))].slice(0, 60);
}
export function verificationStatus(item) {
  if (!item?.verified && !item?.failed) return "No recorded verification";
  return item.failed && (!item.verified || item.failed >= item.verified)
    ? "Last verification failed"
    : "Rows verified";
}
export function draftForStorage(graph) {
  const draft = serializePipeline(graph);
  // Device bindings are references. Never store request bodies, credentials,
  // previews, files or connector samples in the workspace draft.
  const value = JSON.stringify(draft, (key, v) => {
    if (
      key === "params" &&
      v &&
      typeof v === "object" &&
      !Object.keys(v).length
    )
      return v;
    if (
      /^(password|secret|token|authorization|headers|body|params|url|request|apiKey|credential|cookie|connectionString|file|records|samples|response|preview|rawData)$/i.test(
        key,
      )
    )
      throw Error("Private connection settings");
    if (
      typeof v === "string" &&
      /(?:bearer\s+\S+|(?:password|secret|token|api[_-]?key)\s*[:=]|:\/\/[^/\s]+@)/i.test(
        v,
      )
    )
      throw Error("Private value");
    return v;
  });
  if (new TextEncoder().encode(value).length > 400000)
    throw Error("Large draft");
  return JSON.parse(value);
}
export function mergeDraft(local, remote) {
  if (!remote) return { local };
  if (!local || (!local.dirty && remote.revision > local.revision))
    return { local: { ...remote, dirty: false } };
  if (remote.revision !== local.revision && local.dirty) {
    if (JSON.stringify(local.graph) === JSON.stringify(remote.graph))
      return { local: { ...remote, dirty: false } };
    return { local, conflict: remote };
  }
  return { local };
}
export function workspaceAnswer(question, ctx) {
  if (!ctx) return "";
  const q = question
    .trim()
    .toLowerCase()
    .replace(/[?.!]+$/, "");
  if (
    !/^(where (did (i|we) (stop|leave off)|am i)|what (am i looking at|should (i|we) do next)|how do i connect( these)?( two)? nodes)$/.test(
      q,
    )
  )
    return "";
  const summary = [
    ctx.page,
    ctx.tab,
    ctx.component,
    ctx.resourceId ? "Resource " + ctx.resourceId.slice(0, 8) : null,
    ctx.rows != null ? ctx.rows + " rows" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  if (q.includes("connect") && ctx.page === "ETL")
    return "Drag the output circle on the right to the next step’s left input. You can also drop a Python notebook onto an existing line.";
  return (
    summary +
    ". " +
    (ctx.evidence || "") +
    " " +
    (ctx.guide || "Select a resource to inspect its details.")
  );
}
