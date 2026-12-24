import React, { useState } from "react";
import { Link2 } from "lucide-react";
import { inputsFor, MAX_CHAIN } from "@/services/apiChain";

export default function ChainInput({
  upstream,
  rows,
  setRows,
  params,
  method,
  mode,
  onMode,
  onInsert,
}) {
  const [key, select] = useState(""),
    [target, setTarget] = useState(""),
    [busy, setBusy] = useState(false),
    [message, show] = useState("");
  const first = inputsFor(rows?.[0] || {});
  const fields = first.size ? [...first.keys()] : upstream.fields;
  const destinations = params || [
    "URL path",
    "Query parameter",
    ...(method === "POST" ? ["JSON property"] : []),
  ];
  const field = fields.includes(key) ? key : fields[0] || "";
  const destination = destinations.includes(target) ? target : destinations[0];
  async function load() {
    setBusy(true);
    show("");
    try {
      setRows(await upstream.load());
    } catch (e) {
      show(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="chain-input">
      <strong>
        <Link2 size={15} />
        Input from {upstream.name}
      </strong>
      <div className="chain-load">
        <span>
          {rows
            ? rows.length + " input row" + (rows.length === 1 ? "" : "s")
            : "Preview upstream data"}
        </span>
        <button type="button" onClick={load} disabled={busy}>
          {busy ? "Loading..." : rows ? "Refresh input" : "Load input"}
        </button>
      </div>
      {message && <p role="alert">{message}</p>}
      {fields.length > 0 && destination ? (
        <>
          <label>
            Input field
            <select value={field} onChange={(e) => select(e.target.value)}>
              {fields.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {first.has(field) && (
            <code>First value / {String(first.get(field)).slice(0, 120)}</code>
          )}
          <div className="chain-load">
            <select
              aria-label="Insert into"
              value={destination}
              onChange={(e) => setTarget(e.target.value)}
            >
              {destinations.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                show("");
                try {
                  onInsert("{{" + field + "}}", destination, field);
                } catch (e) {
                  show(e.message);
                }
              }}
            >
              Insert field
            </button>
          </div>
        </>
      ) : (
        rows && <p>Map the upstream output to scalar fields first.</p>
      )}
      <label>
        Requests
        <select
          disabled={method === "POST"}
          value={mode}
          onChange={(e) => onMode(e.target.value)}
        >
          <option value="first">First row only</option>
          <option value="all">Each row (up to {MAX_CHAIN})</option>
        </select>
      </label>
    </section>
  );
}
