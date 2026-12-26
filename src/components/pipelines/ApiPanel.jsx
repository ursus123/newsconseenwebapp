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
import ChainInput from "./ChainInput";
import ApiStudio, { drafts } from "./ApiStudio";
import { connectionList } from "@/services/apiExtraction";
import { apiSources } from "@/services/apiSources";
import "./ApiPanel.css";

export default function ApiPanel({
  data,
  company,
  patch,
  onApiPreview,
  upstream,
  chain,
  close,
  remove,
  preview,
  busy,
}) {
  const [sample, setSample] = useState(null);
  const [query, setQuery] = useState("");
  const [editor, edit] = useState(null);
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
      apiMapping: null,
      inputMode: upstream ? "first" : null,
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
      {editor && (
        <ApiStudio
          company={company}
          upstream={upstream}
          data={editor.existing ? data : {}}
          draft={editor.draft}
          close={() => edit(null)}
          apply={(update, result, rows) => {
            patch(update);
            onApiPreview(update, result, rows);
            setBrowse(false);
            setQuery("");
          }}
        />
      )}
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
        <button disabled={busy} aria-label="Close settings" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <fieldset disabled={busy} key={String(browse)} className="cp-content">
        {browse ? (
          <>
            <div className="cp-tools">
              {upstream && (
                <p>
                  Input from <b>{upstream.name}</b>. Insert a field to build a
                  chained request.
                </p>
              )}
              <button
                className="cp-primary api-add"
                onClick={() => {
                  edit({});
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
              {drafts(company)
                .filter((d) => matches(d.form.name))
                .map((d) => (
                  <button
                    key={d.id}
                    className="api-choice"
                    onClick={() => edit({ draft: d })}
                  >
                    <Link2 size={14} />
                    Draft / {d.form.name}
                  </button>
                ))}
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
                        {c.method} · {c.host} {c.secured && " / Credential"}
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
            {(selected || current?.allowed) && (
              <>
                <button
                  className="cp-primary"
                  onClick={() => edit({ existing: true })}
                >
                  <Globe size={15} />
                  Configure &amp; explore
                </button>
                {data.apiMapping && (
                  <p>{data.apiMapping.columns.length} selected columns</p>
                )}
              </>
            )}
            {current && (
              <p>
                {current.method} /{" "}
                {current.server ? "Newsconseen server" : "Browser"} /{" "}
                {current.host}
                {current.secured && " / Saved credential"}
              </p>
            )}
            {selected ? (
              <>
                <p>{selected.provider}</p>
                {selected.railway && (
                  <p className="cp-offline">
                    Requires the Newsconseen Railway API service.
                  </p>
                )}
                {upstream && (
                  <ChainInput
                    upstream={upstream}
                    rows={
                      sample?.id === upstream.id ? sample.rows : upstream.rows
                    }
                    setRows={(rows) => setSample({ id: upstream.id, rows })}
                    params={Object.keys(selected.params)}
                    mode={data.inputMode || "first"}
                    onMode={(inputMode) => patch({ inputMode })}
                    onInsert={(field, key) =>
                      patch({ params: { ...data.params, [key]: field } })
                    }
                  />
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
                    ? "Server request / Public data. The server reads this URL on each preview."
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
            <button onClick={chain} className="cp-primary">
              <Link2 size={14} />
              Chain API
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
