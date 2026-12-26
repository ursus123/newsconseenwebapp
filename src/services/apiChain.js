import { MAX_BYTES, MAX_ROWS } from "./etlLimits.js";
import { project } from "./apiMapping.js";

export const MAX_CHAIN = 20;
const tokens = /\{\{([^{}]+)\}\}/g;
export function inputsFor(row) {
  const fields = new Map();
  function visit(value, name, depth) {
    if (fields.size >= 250 || depth > 16) return;
    if (value == null || Array.isArray(value)) return;
    if (typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (key.includes("{") || key.includes("}")) continue;
        visit(child, name ? name + "." + key : key, depth + 1);
      }
    } else if (name) fields.set(name, value);
  }
  visit(row, "", 0);
  return fields;
}
function hasToken(text) {
  return (
    typeof text === "string" && (text.includes("{{") || text.includes("}}"))
  );
}
export function resolveInput(config, row) {
  const fields = inputsFor(row);
  const used = new Map();
  function value(name) {
    if (!fields.has(name) || !String(fields.get(name)).trim())
      throw Error(
        "Missing input field or empty value: " +
          name +
          ". Check the previous step.",
      );
    const v = fields.get(name);
    used.set(name, v);
    return v;
  }
  function replace(text, encode = false) {
    if (typeof text !== "string") return text;
    if (hasToken(text.replace(tokens, "")))
      throw Error("Incomplete input variable. Insert a field again.");
    return text.replace(tokens, (_, name) => {
      const v = String(value(name));
      if (encode && (v === "." || v === ".."))
        throw Error("Invalid path segment.");
      return encode ? encodeURIComponent(v) : v;
    });
  }
  function json(v) {
    if (Array.isArray(v)) return v.map(json);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => {
          if (hasToken(k)) throw Error("Bind JSON values only.");
          return [k, json(x)];
        }),
      );
    const match = typeof v === "string" && v.match(/^\{\{([^{}]+)\}\}$/);
    return match ? value(match[1]) : replace(v);
  }
  const resolved = { ...config };
  if (config.url) {
    const origin = config.url.match(/^https:\/\/([^/?#]+)/i)?.[1];
    if (
      !origin ||
      hasToken(origin) ||
      config.url.includes("\\") ||
      config.url.includes("#")
    )
      throw Error(
        "Use a fixed public HTTPS host. Only the path and query can use fields.",
      );
    resolved.url = replace(config.url, true);
    if (new URL(resolved.url).origin !== new URL(config.url).origin)
      throw Error("Destination changed.");
  }
  if (
    Object.entries(config.headers || {}).some(
      ([k, v]) => hasToken(k) || hasToken(v),
    )
  )
    throw Error("Headers cannot use input variables.");
  resolved.params = Object.fromEntries(
    Object.entries(config.params || {}).map(([key, v]) => {
      if (hasToken(key)) throw Error("Bind parameter values only.");
      return [key, replace(v)];
    }),
  );
  if (config.method === "POST") resolved.body = json(config.body);
  if (!used.size)
    throw Error(
      "Insert an input field in the request or disconnect the input line.",
    );
  return { resolved, values: Object.fromEntries(used) };
}
export function planned(config, rows, mode) {
  if (!rows?.length) throw Error("Load the input step before testing.");
  if (mode === "all" && config.method === "POST")
    throw Error("POST supports the first row only.");
  const batch = mode === "all" ? rows : rows.slice(0, 1);
  if (batch.length > MAX_CHAIN)
    throw Error(
      "Use a filter or select first row. Limit " +
        MAX_CHAIN +
        " requests per API step.",
    );
  return batch.map((row, index) => {
    try {
      return resolveInput(config, row);
    } catch (e) {
      throw Error("Input row " + (index + 1) + ": " + e.message);
    }
  });
}
export async function requestSeries(
  config,
  input,
  mode,
  confirm,
  send,
  destination,
) {
  function dynamic(x) {
    return x && typeof x === "object"
      ? Object.entries(x).some(([k, v]) => hasToken(k) || dynamic(v))
      : hasToken(x);
  }
  const hasVariables =
    dynamic(config.url) ||
    dynamic(config.params) ||
    dynamic(config.body) ||
    dynamic(config.headers);
  if (!input) {
    if (hasVariables || mode)
      throw Error("Connect an upstream step to this API.");
    return send(config, confirm);
  }
  const batch = planned(config, input, mode);
  const method = config.method || "GET";
  const summary = Object.entries(batch[0].values)
    .map(([key, v]) => key + " = " + String(v).slice(0, 120))
    .join("\n");
  if (
    !confirm(
      (method === "POST" ? "POST can change external data. " : "") +
        "Send " +
        batch.length +
        " " +
        method +
        (config.pagination?.mode
          ? " paginated input(s), up to 100 total requests to "
          : " request(s) to ") +
        destination +
        " using these input fields?\nFirst row\n" +
        summary +
        "\nOnly send public values.",
    )
  )
    throw Error("API request canceled.");
  const budget = { requests: 0, bytes: 0, rows: 0 };
  let bytes = 0;
  const start = performance.now(),
    responses = [];
  for (const item of batch) {
    if (performance.now() - start > 90000)
      throw Error("Request series timed out. Use fewer rows.");
    try {
      const result = await send(item.resolved, () => true, budget);
      if (
        responses.length &&
        Boolean(result.file) !== Boolean(responses[0].file)
      )
        throw Error(
          "Mixed JSON and file responses. Choose a consistent response format.",
        );
      bytes +=
        result.file?.blob.size ?? new Blob([JSON.stringify(result.data)]).size;
      if (bytes > MAX_BYTES) throw Error("Combined responses exceed 32 MB.");
      responses.push({ ...result, values: item.values });
    } catch (e) {
      throw Object.assign(
        Error(
          "Request " +
            (responses.length + 1) +
            " of " +
            batch.length +
            ": " +
            e.message,
        ),
        { diagnostics: e.diagnostics },
      );
    }
  }
  return { ...responses[0], responses };
}
export function mapSeries(result, mapping) {
  for (const [index, part] of (result.responses || [result]).entries()) {
    if (part.fileError)
      throw Error("File " + (index + 1) + ": " + part.fileError);
  }
  const mapped = (part) =>
    !mapping && part.recordsPath
      ? part.recordsPath.reduce((data, key) => data[key], part.data)
      : project(part.data, mapping);
  if (!result.responses) return mapped(result);
  const rows = [];
  for (const [i, part] of result.responses.entries()) {
    try {
      rows.push(...mapped(part));
    } catch (e) {
      throw Error("Response " + (i + 1) + ": " + e.message);
    }
    if (rows.length > MAX_ROWS)
      throw Error("Combined responses exceed 50,000 rows.");
  }
  return rows;
}
