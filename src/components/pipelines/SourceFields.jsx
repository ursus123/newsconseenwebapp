import { MAX_BYTES } from "@/services/etlLimits";
import React, { useState, useEffect } from "react";
import { UploadCloud, Check, Table2, FileSpreadsheet } from "lucide-react";

export const hints = {
  api: "REST & connected APIs",
  web: "Web tables & downloads",
  connector: "Apps & integrations",
  file: "CSV, Excel & JSON",
  database: "SQL & cloud databases",
  table: "Workspace records",
  warehouseInput: "Warehouse snapshots",
  pythonInput: "Pandas & linked scripts",
  snapshot: "Saved data & reports",
};
export function SourcePicker({ data, sources, datasets, patch }) {
  const [query, setQuery] = useState("");
  const tables = data.kind === "table";
  const choices = tables
    ? Object.entries(sources).map(([id, name]) => ({ id, name }))
    : datasets.filter(
        (a) => data.kind === "snapshot" || a.kind === "warehouse",
      );
  const filtered = choices.filter((a) =>
    [a.name, a.kind]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <section className="source-picker">
      <label>
        Find a {tables ? "table" : "dataset"}
        <input
          placeholder="Search by name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {!filtered.length && (
        <p>
          {choices.length
            ? "No results match your search."
            : data.kind === "warehouseInput"
              ? "Load a snapshot into Data Warehouse to use it here."
              : "Save a dataset to use it here."}
        </p>
      )}
      <div>
        {filtered.map((a) => (
          <button
            key={a.id}
            aria-pressed={data.source === a.id}
            onClick={() => patch({ source: a.id, caption: a.name })}
          >
            <Table2 size={16} />
            <span>
              {a.name}
              {!tables && (
                <small>
                  {a.kind} / {a.row_count} rows /{" "}
                  {new Date(a.created_at).toLocaleDateString()}
                </small>
              )}
            </span>
            {data.source === a.id && <Check size={16} />}
          </button>
        ))}
      </div>
    </section>
  );
}
export function FileFields({ data, file, attach, patch }) {
  const [sheets, setSheets] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setSheets([]);
    setError("");
    if (file && /\.xlsx?$/i.test(file.name))
      Promise.all([import("xlsx"), file.arrayBuffer()])
        .then(([xlsx, bytes]) => {
          const names = xlsx.read(bytes, {
            type: "array",
            bookSheets: true,
          }).SheetNames;
          if (live) setSheets(names);
        })
        .catch(() => {
          if (live) setError("Cannot read this workbook.");
        });
    return () => {
      live = false;
    };
  }, [file]);
  function choose(f) {
    if (!f) return;
    if (!/\.(csv|xlsx?|json)$/i.test(f.name) || f.size > MAX_BYTES) {
      setError("Choose CSV, Excel or JSON under 32 MB.");
      return;
    }
    setError("");
    attach(f);
  }
  return (
    <>
      {data.kind === "file" && (
        <label
          className="extract-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!e.currentTarget.querySelector("input").matches(":disabled"))
              choose(e.dataTransfer.files[0]);
          }}
        >
          <UploadCloud size={28} />
          <strong>Drop a file or browse</strong>
          <small>CSV, Excel or JSON</small>
          <input
            type="file"
            accept=".csv,.xlsx,.xls,.json"
            onChange={(e) => {
              choose(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
      {file && (
        <div className="extract-current">
          <FileSpreadsheet size={19} />
          <span>
            {file.name}
            <small>{Math.ceil(file.size / 1000)} KB</small>
          </span>
          <button onClick={() => attach(null)}>Clear</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {sheets.length > 0 && (
        <label>
          Worksheet
          <select
            value={data.sheet || ""}
            onChange={(e) => patch({ sheet: e.target.value })}
          >
            <option value="">First sheet ({sheets[0]})</option>
            {sheets.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      )}
      <p>Up to 50,000 rows and 32 MB per preview.</p>
    </>
  );
}
