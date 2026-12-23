import React, { useState } from "react";
import {
  Globe,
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
import { connectionList } from "@/services/apiExtraction";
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
  const [browse, setBrowse] = useState(!data.source);
  const matches = (str) =>
    str.toLowerCase().includes(query.trim().toLowerCase());
  const saved = connectionList(NotebookStore.getAll());
  const current = saved.find(
    (c) => c.notebookId === data.notebookId && c.cellId === data.cellId,
  );
  const selected = apiSources.find((a) => a.table === data.apiTable);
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
        <button aria-label="Close settings" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <fieldset disabled={busy} key={String(browse)} className="cp-content">
        {browse ? (
          <>
            <div className="cp-tools">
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
              <h4>Connected in Query Builder</h4>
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
                    : "No connected API notebooks on this device. Connect an API in Query Builder or choose a built-in source below."}
                </p>
              )}
              <h4>Built into Newsconseen</h4>
              {!visible.length && <p>No matching built-in APIs.</p>}
              {[...new Set(visible.map((a) => a.category))].map((category) => {
                const items = visible.filter((a) => a.category === category);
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
              })}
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
                  ? "Reads the current GET configuration from this device. Credentials stay out of the pipeline."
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
        <button disabled={busy} onClick={remove}>
          <Trash2 size={14} />
          Remove step
        </button>
        {browse && data.source && (
          <button onClick={() => setBrowse(false)}>Keep current API</button>
        )}
      </footer>
    </aside>
  );
}
