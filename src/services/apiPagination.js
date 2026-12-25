import { defaultPath } from "./apiMapping.js";
import { MAX_ROWS, MAX_BYTES, MAX_REQUESTS } from "./etlLimits.js";

export const modes = {
  page: {
    label: "Page number",
    param: "page",
    sizeParam: "per_page",
    start: 1,
  },
  offset: {
    label: "Offset and limit",
    param: "offset",
    sizeParam: "limit",
    start: 0,
  },
  cursor: {
    label: "Cursor or continuation token",
    param: "cursor",
    nextPath: "next_cursor",
  },
  next: { label: "Next page URL", nextPath: "links.next" },
};
function integer(value, min, max, label) {
  const n = Number(value);
  if (value === "" || !Number.isSafeInteger(n) || n < min || n > max)
    throw Error(label + " must be between " + min + " and " + max + ".");
  return n;
}
function pathOf(name) {
  if (name === "$") return [];
  const keys = name.replace(/^\$\./, "").split(".");
  if (keys.some((k) => !k.trim()) || keys.length > 24)
    throw Error("Enter a dotted JSON path.");
  return keys;
}
function at(data, path) {
  return path.reduce(
    (v, key) =>
      v && typeof v === "object" && Object.hasOwn(v, key) ? v[key] : undefined,
    data,
  );
}

// Merge only the records array. Keep the first envelope for the JSON explorer.
export async function paginate(
  config,
  send,
  { signal, onProgress, budget = { requests: 0, bytes: 0, rows: 0 } } = {},
) {
  const p = config.pagination;
  if (
    !Object.hasOwn(modes, p.mode) ||
    (config.method || "GET").toUpperCase() !== "GET" ||
    !["json", "auto"].includes(config.responseFormat || "json")
  )
    throw Error("Pagination requires a JSON GET request.");
  const { mode } = p,
    defaults = modes[mode];
  const numeric = mode === "page" || mode === "offset";
  const param = (p.param ?? defaults.param ?? "").trim();
  const sizeParam = (p.sizeParam ?? defaults.sizeParam ?? "").trim();
  if (
    (mode !== "next" && !param) ||
    (numeric && (!sizeParam || sizeParam === param))
  )
    throw Error("Choose distinct, non-empty pagination parameter names.");
  const size = numeric
    ? integer(p.size ?? 500, 1, MAX_ROWS, "Page size")
    : null;
  let position = numeric
    ? integer(
        p.start ?? defaults.start,
        0,
        Number.MAX_SAFE_INTEGER - MAX_ROWS,
        "Start",
      )
    : null;
  const limit = integer(
    p.maxPages ?? MAX_REQUESTS,
    1,
    MAX_REQUESTS,
    "Maximum pages",
  );
  const continuation = numeric
    ? null
    : pathOf((p.nextPath ?? defaults.nextPath).trim());
  let path = p.rowsPath?.trim() ? pathOf(p.rowsPath.trim()) : null;
  let url = new URL(config.url);
  const origin = url.origin;
  for (const [key, value] of Object.entries(config.params || {}))
    url.searchParams.set(key, value);
  const seen = new Set(),
    pages = new Set(),
    rows = [];
  const start = performance.now();
  let envelope,
    bytes = 0;
  for (let page = 1; page <= limit; page++) {
    signal?.throwIfAborted();
    if (++budget.requests > MAX_REQUESTS)
      throw Error(
        "API step exceeds 100 requests. Use larger pages or fewer inputs.",
      );
    if (numeric) {
      url.searchParams.set(param, position);
      url.searchParams.set(sizeParam, size);
    }
    if (seen.has(url.href))
      throw Error("Repeated next URL or cursor. Check pagination settings.");
    seen.add(url.href);
    onProgress?.({ page, rows: rows.length });
    try {
      signal?.throwIfAborted();
      const result = await send({
        ...config,
        url: url.href,
        params: {},
        responseFormat: "json",
      });
      signal?.throwIfAborted();
      const { data, diagnostics } = result;
      bytes += diagnostics.bytes;
      budget.bytes += diagnostics.bytes;
      if (budget.bytes > MAX_BYTES)
        throw Error("Combined responses exceed 32 MB.");
      path ??= defaultPath(data);
      const list = at(data, path);
      if (!Array.isArray(list))
        throw Error(
          "Records path must point to a JSON array. Check the response in JSON explorer.",
        );
      budget.rows += list.length;
      if (budget.rows > MAX_ROWS)
        throw Error("Combined responses exceed 50,000 rows. Narrow the query.");
      if (list.length) {
        const signature = JSON.stringify(list);
        if (pages.has(signature))
          throw Error(
            "Repeated page. Check the provider's pagination parameters.",
          );
        pages.add(signature);
      }
      if (page === 1) {
        envelope = data;
        if (!path.length) envelope = rows;
        else at(envelope, path.slice(0, -1))[path.at(-1)] = rows;
      }
      for (const row of list) rows.push(row);
      let done;
      if (numeric) {
        done = !list.length || (p.stopShort && list.length < size);
        position += mode === "page" ? 1 : list.length;
      } else {
        const next = at(data, continuation);
        done = next == null || next === "";
        if (!done) {
          if (mode === "cursor") {
            if (!["string", "number"].includes(typeof next))
              throw Error("Expected a cursor string or number.");
            url.searchParams.set(param, String(next));
          } else {
            if (typeof next !== "string")
              throw Error("Expected a next page URL.");
            url = new URL(next, url);
            if (
              url.origin !== origin ||
              url.username ||
              url.password ||
              url.hash
            )
              throw Error(
                "Next page must use the same HTTPS origin without credentials or fragments.",
              );
          }
        }
      }
      if (done)
        return {
          data: envelope,
          recordsPath: path,
          diagnostics: {
            ...diagnostics,
            pages: page,
            recordCount: rows.length,
            bytes,
            elapsed: Math.round(performance.now() - start),
          },
        };
    } catch (e) {
      if (signal?.aborted) throw Error("Pagination canceled.");
      throw Object.assign(Error("Page " + page + ": " + e.message), {
        diagnostics: {
          ...e.diagnostics,
          pages: page - 1,
          recordCount: rows.length,
          elapsed: Math.round(performance.now() - start),
        },
      });
    }
  }
  throw Error(
    "Reached the page limit before the end. Increase the limit or narrow the query. No partial result was loaded.",
  );
}
