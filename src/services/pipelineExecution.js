import { createRun, traceStep } from "./etlProvenance.js";
import {
  plan,
  stage,
  inputName,
  isPython,
  connectedScript,
} from "./etlGraph.js";
import { prepare, productDiff, validateRows } from "./etl.js";

function required(value, label) {
  if (!String(value ?? "").trim()) throw Error("Enter " + label + ".");
  return value;
}
function filter(rows, { operator, column, value }) {
  required(operator, "an operator");
  if (!rows.some((row) => Object.hasOwn(row, column)))
    throw Error("Select an existing filter column.");
  return validateRows(
    rows.filter((row) => {
      const x = row[column];
      if (operator === "IS NULL") return x == null;
      if (operator === "IS NOT NULL") return x != null;
      if (x == null) return false;
      const y = typeof x === "number" ? Number(value) : String(value ?? "");
      switch (operator) {
        case "=":
          return String(x) === String(y);
        case "!=":
          return String(x) !== String(y);
        case ">":
          return x > y;
        case "<":
          return x < y;
        case ">=":
          return x >= y;
        case "<=":
          return x <= y;
        case "CONTAINS":
          return String(x).includes(y);
        case "IN":
        case "NOT IN":
          return (
            String(value)
              .split(",")
              .map((v) => v.trim())
              .includes(String(x)) ===
            (operator === "IN")
          );
        default:
          throw Error("Unsupported filter operator.");
      }
    }),
  );
}

export async function executePipeline(
  graph,
  { read, notebook, stop, resolveNotebook, onStep },
) {
  const order = plan(graph, stop),
    outputs = new Map(),
    results = [];
  const cache = new Map();
  const run = createRun(graph.name),
    traces = new Map();
  for (const { id, incoming, data } of order) {
    const startedAt = new Date().toISOString(),
      reads = [],
      scripts = [];
    async function table(key, nodeId, input) {
      const token = ["file", "sample", "api"].includes(key) ? nodeId : key;
      const cached = cache.has(token);
      if (!cached) {
        const sources = [];
        const records = await read(key, nodeId, input, (source) =>
          sources.push(source),
        );
        if (!sources.length)
          sources.push({
            type: "Input",
            name: [
              "products",
              "persons",
              "enterprises",
              "tasks",
              "transactions",
              "addresses",
            ].includes(key)
              ? key
              : undefined,
          });
        cache.set(token, {
          records,
          receipt: {
            readAt: new Date().toISOString(),
            rows: records.length,
            sources,
          },
        });
      }
      const { records, receipt } = cache.get(token);
      reads.push({ ...receipt, cached });
      return records;
    }
    const { kind, source } = data;
    let [rows, second] = incoming.map((key) => outputs.get(key));
    let log = "";
    async function evaluate(tables, code) {
      scripts.push(code);
      const result = await notebook(tables, code);
      log = result.print_output;
      return validateRows(result.rows);
    }
    const sql = (query) =>
      evaluate({ source: rows }, "output = sql(" + JSON.stringify(query) + ")");
    try {
      onStep?.(id, { status: "running" });
      if (stage(kind) === "source" || (isPython(kind) && !incoming.length)) {
        if (isPython(kind)) {
          const tables = {};
          if (data.join) tables.source = await table(data.join);
          rows = await evaluate(
            tables,
            data.notebookId
              ? required(
                  resolveNotebook?.(data.notebookId),
                  "a linked notebook available on this device",
                )
              : required(data.script, "a Python script"),
          );
        } else
          rows = validateRows(
            await table(source, id, kind === "api" ? rows : undefined),
          );
        if (data.filter)
          rows = await sql("SELECT * FROM source WHERE " + data.filter);
        if (data.limit) {
          const limit = Number(data.limit);
          if (!Number.isInteger(limit) || limit < 1)
            throw Error("Invalid row limit.");
          rows = rows.slice(0, limit);
        }
      } else if (kind === "filter") rows = filter(rows, data);
      else if (kind === "Visual") rows = prepare(rows, data);
      else if (kind === "union")
        rows = validateRows(incoming.flatMap((key) => outputs.get(key)));
      else if (kind === "validate") {
        const fields = required(data.fields, "required columns")
          .split(",")
          .map((s) => s.trim());
        const bad = rows.filter((r) =>
          fields.some((k) => r[k] == null || r[k] === ""),
        );
        if (bad.length)
          throw Error(bad.length + " rows missing required values.");
      } else if (kind === "rename")
        rows = await sql(
          "SELECT " + required(data.expressions, "columns") + " FROM source",
        );
      else if (kind === "aggregate") {
        const keys = data.group_by?.trim();
        rows = await sql(
          "SELECT " +
            (keys ? keys + ", " : "") +
            required(data.metrics, "aggregate metrics") +
            " FROM source" +
            (keys ? " GROUP BY " + keys : ""),
        );
      } else if (kind === "join") {
        const rightKey = String(data.right_table || "")
          .replace(/^raw_/, "")
          .replace(/^people$/, "persons");
        if (!second) second = await table(rightKey);
        const how = {
          INNER: "inner",
          LEFT: "left",
          RIGHT: "right",
          "FULL OUTER": "outer",
          CROSS: "cross",
        }[data.join_type];
        if (!how) throw Error("Select a join type.");
        const keys =
          how === "cross"
            ? ""
            : ", left_on=" +
              JSON.stringify(required(data.left_key, "left key")) +
              ", right_on=" +
              JSON.stringify(required(data.right_key, "right key"));
        rows = await evaluate(
          { source: rows, second },
          'output = df.merge(inputs["second"], how="' + how + '"' + keys + ")",
        );
      } else if (isPython(kind) || kind === "SQL") {
        const tables = { source: rows };
        const first = order.find((n) => n.id === incoming[0]);
        const name = first.data.source;
        if (
          [
            "products",
            "persons",
            "enterprises",
            "tasks",
            "transactions",
            "addresses",
          ].includes(name)
        )
          tables[name === "persons" ? "people" : name] = rows;
        incoming.slice(1).forEach((key, i) => {
          tables[inputName(i + 1)] = outputs.get(key);
        });
        if (data.join)
          tables[data.join === "persons" ? "people" : data.join] = await table(
            data.join,
          );
        rows = await evaluate(
          tables,
          kind === "SQL"
            ? "output = sql(" + JSON.stringify(data.script) + ")"
            : data.notebookId
              ? required(
                  resolveNotebook?.(data.notebookId),
                  "a linked notebook available on this device",
                )
              : connectedScript(data),
        );
      } else if (kind === "products")
        rows = productDiff(rows, await table("products"));
      else if (!["raw", "warehouse", "report"].includes(kind))
        throw Error("Unsupported step.");
      const provenance = await traceStep({
        run,
        data,
        id,
        parents: incoming.map((parent) => traces.get(parent)),
        reads,
        rows,
        startedAt,
        code: scripts,
      });
      traces.set(id, provenance);
      outputs.set(id, rows);
      onStep?.(id, {
        status: rows.length ? "success" : "warning",
        count: rows.length,
      });
      results.push({
        id,
        kind,
        rows,
        log,
        provenance,
        title: data.caption || kind,
        output: stage(kind) === "destination",
      });
    } catch (e) {
      onStep?.(id, { status: "failed" });
      throw Error(
        "Step " + (results.length + 1) + " (" + kind + "): " + e.message,
      );
    }
  }
  return results;
}
