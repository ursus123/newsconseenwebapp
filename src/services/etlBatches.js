import { BATCH_ROWS, MAX_BYTES, MAX_ROWS } from "./etlLimits.js";
import { validateRows } from "./etl.js";

// Leave room for PostgreSQL jsonb text formatting under the 5 MB constraint.
const batchBytes = 2400000;
export function snapshotInsert(asset) {
  if (asset.kind === "pipeline") return asset;
  validateRows(asset.records);
  const encoder = new TextEncoder();
  const parts = [];
  let batch = [],
    bytes = 2;
  for (const row of asset.records) {
    const size = encoder.encode(JSON.stringify(row)).length + 1;
    if (size + 2 > batchBytes)
      throw Error("A record exceeds 2.4 MB. Select fewer fields.");
    if (batch.length === BATCH_ROWS || bytes + size > batchBytes) {
      parts.push(batch);
      batch = [];
      bytes = 2;
    }
    batch.push(row);
    bytes += size;
  }
  if (!parts.length) return asset;
  parts.push(batch);
  const ids = parts.map(() => crypto.randomUUID());
  // PostgREST receives a single array. A failed insert rolls back every part.
  return parts.map((records, index) => ({
    ...asset,
    id: ids[index],
    records,
    definition:
      index === 0
        ? {
            ...asset.definition,
            batchIds: ids.slice(1),
            totalRows: asset.records.length,
          }
        : { batchParent: ids[0] },
  }));
}

export async function readSnapshot(root, fetchParts) {
  const { batchParent, batchIds, totalRows } = root.definition || {};
  const invalid = () =>
    Error(
      "Snapshot batches are incomplete or inconsistent. Reload the dataset.",
    );
  if (batchParent) throw invalid();
  if (!batchIds) return root;
  if (
    !Array.isArray(batchIds) ||
    !batchIds.length ||
    batchIds.length > 150 ||
    new Set(batchIds).size !== batchIds.length ||
    !Number.isInteger(totalRows) ||
    totalRows > MAX_ROWS
  )
    throw invalid();
  const records = [...root.records];
  let bytes = new Blob([JSON.stringify(records)]).size;
  for (let i = 0; i < batchIds.length; i += 16) {
    const ids = batchIds.slice(i, i + 16);
    const parts = await fetchParts(ids);
    const byId = new Map(parts.map((p) => [p.id, p]));
    for (const id of ids) {
      const part = byId.get(id);
      if (
        !part ||
        part.company_id !== root.company_id ||
        part.kind !== root.kind ||
        part.definition?.batchParent !== root.id ||
        !part.records?.length ||
        part.records.length > BATCH_ROWS
      )
        throw invalid();
      bytes += new Blob([JSON.stringify(part.records)]).size - 1;
      records.push(...part.records);
      if (records.length > totalRows || bytes > MAX_BYTES) throw invalid();
    }
  }
  if (records.length !== totalRows) throw invalid();
  return { ...root, records: validateRows(records), row_count: records.length };
}

export async function readTable(fetchPage) {
  const records = [],
    ids = new Set();
  let expected,
    bytes = 1;
  do {
    const { data, error, count } = await fetchPage(
      records.length,
      records.length + BATCH_ROWS - 1,
    );
    if (error) throw Error(error.message);
    if (count > MAX_ROWS)
      throw Error("Table exceeds 50,000 rows. Select a smaller source.");
    expected ??= count;
    if (
      !Number.isInteger(count) ||
      count !== expected ||
      (!data.length && records.length < count)
    )
      throw Error("Table changed while reading. Run the preview again.");
    bytes += new Blob([JSON.stringify(data)]).size - 1;
    if (bytes > MAX_BYTES) throw Error("Table exceeds 32 MB.");
    for (const record of data) {
      if (record.id == null || ids.has(record.id))
        throw Error("Missing or repeated table ID. Run the preview again.");
      ids.add(record.id);
      records.push(record);
    }
  } while (records.length < expected);
  if (records.length !== expected)
    throw Error("Table changed while reading. Run the preview again.");
  return validateRows(records);
}
