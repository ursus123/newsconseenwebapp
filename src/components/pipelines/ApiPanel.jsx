import React, { useState } from "react";
import {
  Globe,
  Plus,
  ChevronRight,
  Search,
  X,
  ArrowLeft,
  Trash2,
  Link2,
  Play,
  ChevronDown,
} from "lucide-react";
import { NotebookStore } from "@/components/querybuilder/NotebookStore";
import { connectionList, fetchConnection } from "@/services/apiExtraction";
import { apiSources } from "@/services/apiSources";
import "./ApiPanel.css";

export default function ApiPanel({
  data,
  patch,
  close,
  remove,
  preview,
  busy,
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  async function connect(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = fields.get("apiName").trim();
    const url = fields.get("endpoint").trim();
    if (!name) return setError("Enter a connection name.");
    const id = "api_" + crypto.randomUUID().replaceAll("-", "");
    const cell = {
      id: crypto.randomUUID(),
      type: "api_config",
      status: "idle",
      output: null,
      source: JSON.stringify(
        { url, execution: "server", method: "GET", headers: {}, params: {} },
        null,
        2,
      ),
    };
    const notebook = {
      id,
      name,
      type: "api",
      cells: [cell],
      connected: true,
      outputSchema: [],
      updatedAt: new Date().toISOString(),
    };
    const notebooks = { [id]: notebook };
    const [item] = connectionList(notebooks);
    if (!item.allowed)
      return setError("Use an HTTPS URL without a username or password.");
    setTesting(true);
    setError("");
    try {
      await fetchConnection(item, notebooks, () => true);
      NotebookStore.set(id, notebook);
      setAdding(false);
      setQuery("");
      choose(item);
    } catch (err) {
      setError(
        err.name === "QuotaExceededError"
          ? "Device storage is full. Free some space and retry."
          : err.message || "Could not connect to the extraction service.",
      );
    } finally {
      setTesting(false);
    }
  }
  const [browse, setBrowse] = useState(!data.source);
  const matches = (str) =>
    str.toLowerCase().includes(query.trim().toLowerCase());
  const saved = connectionList(NotebookStore.getAll());
  const current = saved.find(
    (c) => c.notebookId === data.notebookId && c.cellId === data.cellId,
  );
  const selected = apiSources.find((a) => a.table === data.apiTable);
  const [scope, setScope] = useState("All");
  const visible = apiSources.filter((a) =>
    matches([a.label, a.provider, a.table, a.category].join(" ")),
  );
  const local = saved.filter((a) => matches(a.label + " " + a.host));
  function choose(item) {
    patch({
      source: "api",
      apiTable: item.table || "",
      notebookId: item.notebookId || "",
      cellId: item.cellId || "",
      params: { ...item.params },
      caption: item.label,
      providerName: item.label,
      sourceLabel: item.table || "Query Builder",
    });
    setBrowse(false);
  }
  return (
    <aside className="cp-panel api-panel" aria-label="API settings">
      <header>
        {browse ? (
          <span className="cp-plug">
            <Globe size={19} />
          </span>
        ) : (
          <button aria-label="Change API" onClick={() => setBrowse(true)}>
            <ArrowLeft size={16} />
          </button>
        )}
        <div>
          <h3>{browse ? "APIs" : data.caption}</h3>
          <p>
            {browse
              ? "Connected sources and built-in APIs"
              : current?.host || selected?.category || "Query Builder"}
          </p>
        </div>
        <button disabled={testing} aria-label="Close settings" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <fieldset
        disabled={busy || testing}
        key={String(browse)}
        className="cp-content"
      >
        {adding ? (
          <form className="cp-binding" onSubmit={connect}>
            <h3>Add custom API</h3>
            <p>
              Newsconseen servers fetch public HTTPS JSON. The name and URL are
              saved in Query Builder on this device. Leave secrets out of the
              URL.
            </p>
            <label className="cp-label">
              Connection name
              <input
                name="apiName"
                required
                autoFocus
                placeholder="City weather"
                maxLength={100}
              />
            </label>
            <label className="cp-label">
              Endpoint URL
              <input
                name="endpoint"
                type="url"
                required
                placeholder="https://example.org/weather?city=Paris"
              />
            </label>
            {error && (
              <p className="cp-offline" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="cp-primary">
              <Link2 size={15} />
              {testing ? "Testing…" : "Test GET and save"}
            </button>
            <button type="button" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </form>
        ) : browse ? (
          <>
            <div className="cp-tools">
              <button
                className="cp-primary api-add"
                onClick={() => {
                  setError("");
                  setAdding(true);
                }}
              >
                <Plus size={16} /> Add custom API
              </button>
              <label>
                <Search size={16} />
                <input
                  aria-label="Search APIs"
                  placeholder="Search APIs or providers"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            </div>
            <div className="cp-list">
              <nav className="extract-tabs">
                {["All", "Connected", "Built-in"].map((t) => (
                  <button
                    key={t}
                    aria-pressed={scope === t}
                    onClick={() => setScope(t)}
                  >
                    {t}
                  </button>
                ))}
              </nav>
              <section hidden={scope === "Built-in"}>
                <h4>Connected in Query Builder ({local.length})</h4>
                {local.map((c) => (
                  <button
                    className="api-choice"
                    disabled={!c.allowed}
                    key={c.notebookId + ":" + c.cellId}
                    onClick={() => choose(c)}
                  >
                    <span className="cp-mark">
                      <Link2 size={16} />
                    </span>
                    <span>
                      {c.label}
                      <small>
                        {c.method} · {c.host}{" "}
                        {!c.allowed && " · Requires HTTPS GET"}
                      </small>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                ))}
                {!local.length && (
                  <p>
                    {query
                      ? "No matching saved connections."
                      : "Add a custom API above or choose a built-in source below."}
                  </p>
                )}
              </section>
              <section hidden={scope === "Connected"}>
                <h4>Built into Newsconseen ({visible.length})</h4>
                {!visible.length && <p>No matching built-in APIs.</p>}
                {[...new Set(visible.map((a) => a.category))].map(
                  (category) => {
                    const items = visible.filter(
                      (a) => a.category === category,
                    );
                    return (
                      <details key={category + query} open>
                        <summary>
                          <ChevronDown size={14} />
                          {category}
                          <span>{items.length}</span>
                        </summary>
                        {items.map((item) => (
                          <button
                            key={item.table}
                            className="api-choice"
                            onClick={() => choose(item)}
                          >
                            <span className="cp-mark">
                              <Globe size={16} />
                            </span>
                            <span>
                              {item.label}
                              <small>
                                {item.railway ? "Via Railway · " : ""}
                                {item.provider}
                              </small>
                            </span>
                            <ChevronRight size={14} />
                          </button>
                        ))}
                      </details>
                    );
                  },
                )}
              </section>
            </div>
          </>
        ) : (
          <div className="cp-binding">
            {selected ? (
              <>
                <p>{selected.provider}</p>
                {selected.railway && (
                  <p className="cp-offline">
                    Requires the Newsconseen Railway API service.
                  </p>
                )}
                <h4>Request parameters</h4>
                {Object.keys(selected.params).map((field) => (
                  <label key={field} className="cp-label">
                    {field.replaceAll("_", " ")}
                    <input
                      value={data.params[field] ?? ""}
                      onChange={(e) =>
                        patch({
                          params: { ...data.params, [field]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
                {selected.table.startsWith("weather_") && (
                  <p>City overrides coordinates.</p>
                )}
                <p>
                  Parameters are saved with the pipeline. Use public search
                  values only.
                </p>
              </>
            ) : (
              <p>
                {current?.allowed
                  ? current.server
                    ? "Server GET / Public JSON. The server reads this URL on each preview."
                    : "Reads the current GET configuration from this device. Credentials stay out of the pipeline."
                  : "This connection is unavailable. Choose another API or reconnect in Query Builder."}
              </p>
            )}
            <button
              className="cp-primary"
              disabled={!selected && !current?.allowed}
              onClick={preview}
            >
              <Play size={14} />
              Preview this step
            </button>
            <button onClick={() => setBrowse(true)}>Choose another API</button>
          </div>
        )}
      </fieldset>
      <footer>
        <button disabled={busy || testing} onClick={remove}>
          <Trash2 size={14} />
          Remove step
        </button>
        {browse && !adding && data.source && (
          <button onClick={() => setBrowse(false)}>Keep current API</button>
        )}
      </footer>
    </aside>
  );
}
