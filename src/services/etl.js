import { MAX_BYTES, MAX_ROWS } from "./etlLimits.js";
export function validateRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error("No rows to process.");
  if (
    rows.length > MAX_ROWS ||
    new Blob([JSON.stringify(rows)]).size > MAX_BYTES
  )
    throw Error("Use a smaller input. Limit 50,000 rows and 32 MB per step.");
  if (
    rows.some(
      (r) =>
        !r ||
        typeof r !== "object" ||
        Array.isArray(r) ||
        !Object.keys(r).length,
    )
  )
    throw Error("Expected an array of non-empty records.");
  return rows;
}

export function prepare(rows, { field, contains, unique }) {
  validateRows(rows);
  if (field && !rows.some((row) => Object.hasOwn(row, field)))
    throw Error("Unknown filter column.");
  const seen = new Set();
  return validateRows(
    rows.filter((row) => {
      if (
        field &&
        !String(row[field] ?? "")
          .toLowerCase()
          .includes(contains.toLowerCase())
      )
        return false;
      if (!unique) return true;
      if (row[unique] == null) throw Error("Missing deduplication key");
      if (seen.has(row[unique])) return false;
      seen.add(row[unique]);
      return true;
    }),
  );
}

export function productDiff(rows, products) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const seen = new Set();
  return validateRows(
    rows
      .map(({ id, description }) => {
        const key = String(id);
        const current = byId.get(key);
        if (
          !current ||
          seen.has(key) ||
          typeof description !== "string" ||
          !description.trim() ||
          description.length > 2000
        )
          throw Error(
            "Each row needs a unique existing product id and a description of 1–2,000 characters.",
          );
        seen.add(key);
        return { id, before: current.description, description };
      })
      .filter((r) => r.before !== r.description),
  );
}
