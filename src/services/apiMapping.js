import { MAX_ROWS } from "./etlLimits.js";
const object = (v) => v !== null && typeof v === "object";
export const kind = (v) =>
  v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
export const displayPath = (path) =>
  "$" +
  path
    .map((k) =>
      k === null
        ? "[*]"
        : typeof k === "number"
          ? "[" + k + "]"
          : /^[a-zA-Z_]\w*$/.test(k)
            ? "." + k
            : "[" + JSON.stringify(k) + "]",
    )
    .join("");
export const defaultPath = (data) => {
  if (Array.isArray(data)) return [];
  const name = ["results", "data", "items"].find((k) =>
    Array.isArray(data?.[k]),
  );
  return name ? [name] : [];
};
const own = (v, k) => (object(v) && Object.hasOwn(v, k) ? v[k] : undefined);
function walk(data, path) {
  let rows = [data];
  for (const k of path) {
    rows =
      k === null
        ? rows.flatMap((v) => (Array.isArray(v) ? v : []))
        : rows.map((v) => own(v, k)).filter((v) => v !== undefined);
  }
  return rows;
}
export function childPath(data, path, field) {
  return [
    ...path,
    ...(walk(data, path).some(Array.isArray) ? [null] : []),
    ...field,
  ];
}
function records(data, path) {
  return walk(data, path).flatMap((v) => (Array.isArray(v) ? v : [v]));
}
function fieldPaths(row, path, save) {
  if (path.length < 16 && kind(row) === "object" && Object.keys(row).length) {
    for (const [k, value] of Object.entries(row))
      fieldPaths(value, [...path, k], save);
  } else save(path);
}
export function inspect(data, path) {
  const all = records(data, path);
  const sample = all.slice(0, 1000);
  const columns = new Map();
  for (const row of sample)
    fieldPaths(row, [], (p) => {
      const id = JSON.stringify(p);
      if (!columns.has(id) && columns.size < 250)
        columns.set(id, {
          path: p,
          name: p.length ? displayPath(p).replace(/^\$\.?/, "") : "value",
          types: new Set(),
          present: 0,
        });
      const c = columns.get(id);
      if (c) {
        const val = p.reduce(own, row);
        c.types.add(kind(val));
        if (val != null) c.present++;
      }
    });
  return {
    count: all.length,
    fields: [...columns.values()].map((c) => ({
      ...c,
      type: [...c.types].join(" / "),
      missing: sample.length - c.present,
    })),
  };
}
export function project(data, mapping, limit = MAX_ROWS) {
  if (!mapping)
    return Array.isArray(data)
      ? data
      : [data?.results, data?.data, data?.items].find(Array.isArray) || [data];
  const { path, columns } = mapping;
  const names = columns.map((c) => c.name.trim());
  if (!names.length) throw Error("Select at least one field.");
  if (
    names.some(
      (n) => !n || ["__proto__", "constructor", "prototype"].includes(n),
    ) ||
    new Set(names).size !== names.length
  )
    throw Error("Use unique, non-empty column names without reserved keys.");
  const all = records(data, path);
  if (!all.length)
    throw Error(
      "No records at " + displayPath(path) + ". Choose another path.",
    );
  if (limit === MAX_ROWS && all.length > limit)
    throw Error("Over 50,000 rows. Choose a smaller result before loading.");
  const sample = all.slice(0, limit);
  if (
    !sample.some((r) =>
      columns.some((c) => c.path.reduce(own, r) !== undefined),
    )
  )
    throw Error("Selected fields are missing. Check the schema.");
  return sample.map((row) =>
    Object.fromEntries(
      columns.map((c, i) => [names[i], c.path.reduce(own, row) ?? null]),
    ),
  );
}

export function simplifyNames(columns) {
  const used = new Set(["__proto__", "constructor", "prototype"]);
  return columns.map((column) => {
    const leaf = String(column.path.at(-1) ?? "value");
    const base =
      leaf
        .normalize("NFKC")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/[^\p{L}\p{N}]+/gu, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase() || "value";
    let name = base;
    for (let i = 2; used.has(name); i++) name = base + "_" + i;
    used.add(name);
    return { ...column, name };
  });
}
