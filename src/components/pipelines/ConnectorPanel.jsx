import React, { useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Database,
  FileSpreadsheet,
  FileText,
  Landmark,
  Maximize2,
  Minimize2,
  Plug,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  ConnectorSetup,
  useConnectorDirectory,
} from "@/pages/Connectors";
import logos from "./providerIcons.json";
import "./ConnectorPanel.css";

// Selected public provider marks from Simple Icons (simpleicons.org).
export function ProviderMark({ id, category }) {
  const logo = logos[id];
  const Icon =
    {
      aws_rds: Cloud,
      excel: FileSpreadsheet,
      csv: FileText,
      mssql_db: Database,
      bank_statement: Landmark,
    }[id] ||
    (category === "database"
      ? Database
      : category === "file"
        ? FileSpreadsheet
        : Plug);
  const color =
    logo?.color ||
    {
      excel: "#16764c",
      aws_rds: "#b5630a",
      mssql_db: "#bf3036",
      csv: "#117554",
    }[id] ||
    "#3762ad";
  return (
    <span
      className="cp-mark"
      style={{ color, backgroundColor: color + "10" }}
      aria-hidden="true"
    >
      {logo ? (
        <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
          <path d={logo.path} />
        </svg>
      ) : (
        <Icon size={20} />
      )}
    </span>
  );
}
function recentIds(company) {
  try {
    return JSON.parse(
      localStorage.getItem("etl.recent." + company) || "[]",
    ).filter((id) => typeof id === "string");
  } catch {
    return [];
  }
}
export default function ConnectorPanel({
  company,
  data,
  busy,
  sources,
  patch,
  attach,
  remove,
  close,
  preview,
  refit,
}) {
  const {
    catalogData,
    sortedCategories,
    enterprises,
    schedulesData,
    scheduleByConnector,
    lastRunByConnector,
  } = useConnectorDirectory(company);
  const [view, setView] = useState(
    data.source ? "bound" : data.providerId ? "setup" : "catalog",
  );
  const body = React.useRef(null);
  const [selected, setSelected] = useState(data.providerId);
  const [wide, setWide] = useState(false);
  const [width, setWidth] = useState(418);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  React.useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [view, filter, search]);
  const [recent, setRecent] = useState(() => recentIds(company));
  const [table, setTable] = useState(
    data.source === "sample" ? "" : data.source || "",
  );
  const [label, setLabel] = useState(data.providerId ? data.caption || "" : "");
  const providers =
    data.kind === "database"
      ? catalogData.connectors.filter((c) => c.category === "database")
      : catalogData.connectors;
  const provider = providers.find((c) => c.id === selected);
  const schedule = scheduleByConnector[selected];
  const configured = (id) => !!scheduleByConnector[id];
  const scheduledKey =
    schedule?.entity_type === "people" ? "persons" : schedule?.entity_type;
  const [category, setCategory] = useState("");
  const visible = providers
    .filter((c) => !category || c.category === category)
    .filter(
      (c) =>
        (filter === "All" ||
          (filter === "Configured"
            ? configured(c.id)
            : recent.includes(c.id) || !!lastRunByConnector[c.id])) &&
        [c.name, c.id, CATEGORY_LABELS[c.category], c.description]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
  const categories = filter === "Recent" ? ["recent"] : sortedCategories;
  function choose(c) {
    setSelected(c.id);
    setView("setup");
    setTable("");
    setLabel("");
    const ids = [c.id, ...recent.filter((id) => id !== c.id)].slice(0, 10);
    setRecent(ids);
    try {
      localStorage.setItem("etl.recent." + company, JSON.stringify(ids));
    } catch {}
  }
  function bind(source, rows, detail) {
    const name = label.trim() || provider.name;
    const binding = {
      providerId: provider.id,
      providerName: provider.name,
      category: provider.category,
      caption: name,
      source,
      sourceLabel: detail,
    };
    if (rows) attach(rows, name, binding);
    else patch(binding);
    setView("bound");
  }
  function resize(e) {
    const start = e.clientX,
      base = e.currentTarget.parentElement.getBoundingClientRect().width;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.onpointermove = (event) => {
      setWide(false);
      setWidth(Math.max(342, Math.min(760, base + start - event.clientX)));
    };
    e.currentTarget.onlostpointercapture = () => {
      e.currentTarget.onpointermove = null;
      refit();
    };
  }
  const catalog = view === "catalog" || (!provider && view !== "bound");
  const chosen = view === "bound" ? data.providerName : provider?.name;
  return (
    <aside
      className={"cp-panel" + (wide ? " cp-wide" : "")}
      style={{ "--cp-width": width + "px" }}
      aria-label="Connector settings"
    >
      <div
        className="cp-resize"
        onPointerDown={resize}
        title="Drag to resize"
      />
      <header>
        {catalog ? (
          <span className="cp-plug">
            <Plug size={20} />
          </span>
        ) : (
          <button
            aria-label="Back to connector catalog"
            onClick={() => setView("catalog")}
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <div>
          <h3>
            {catalog
              ? data.kind === "database"
                ? "Database"
                : "Connectors"
              : chosen || "Synced table"}
          </h3>
          <p>
            {catalog
              ? "Select a source for this step"
              : view === "bound"
                ? "Pipeline input"
                : "Configure source"}
          </p>
        </div>
        <button
          aria-label={wide ? "Collapse panel" : "Expand panel"}
          onClick={() => {
            setWide(!wide);
            refit();
          }}
        >
          {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        <button aria-label="Close settings" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <fieldset ref={body} disabled={busy} className="cp-content">
        {catalog ? (
          <>
            <div className="cp-tools">
              <label>
                <Search size={16} />
                <input
                  aria-label="Search connectors"
                  placeholder="Search connectors"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </label>
              <div>
                {["All", "Configured", "Recent"].map((f) => (
                  <button
                    key={f}
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="cp-list">
              {data.kind !== "database" && (
                <select
                  className="extract-category"
                  aria-label="Connector category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">All categories</option>
                  {sortedCategories.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c] || c}
                    </option>
                  ))}
                </select>
              )}
              {catalogData.offline && (
                <p className="cp-offline" role="status">
                  Built-in catalog / Live service unavailable. Use a local file
                  or a synced table.
                </p>
              )}
              {!visible.length && (
                <p>
                  {search
                    ? "No matching connectors."
                    : filter === "Configured"
                      ? schedulesData.unavailable
                        ? "Could not retrieve saved schedules."
                        : "No saved schedules found."
                      : "No recently used connectors."}
                </p>
              )}
              {categories.map((cat) => {
                const group =
                  cat === "recent"
                    ? [...visible].sort((a, b) =>
                        recent.indexOf(a.id) < 0
                          ? 1
                          : recent.indexOf(b.id) < 0
                            ? -1
                            : recent.indexOf(a.id) - recent.indexOf(b.id),
                      )
                    : visible.filter((c) => c.category === cat);
                return (
                  group.length > 0 && (
                    <details key={cat + search + filter} open>
                      <summary>
                        <ChevronDown size={14} />
                        {CATEGORY_LABELS[cat] || cat}
                        <span>{group.length}</span>
                      </summary>
                      <div className="cp-cards">
                        {group.map((c) => (
                          <button
                            key={c.id}
                            title={c.description}
                            disabled={c.status !== "available"}
                            onClick={() => choose(c)}
                          >
                            <ProviderMark id={c.id} category={c.category} />
                            <span>
                              {c.name}
                              {c.status !== "available" ? (
                                <small>Coming soon</small>
                              ) : configured(c.id) ? (
                                <small>Scheduled</small>
                              ) : null}
                            </span>
                            <ChevronRight size={13} />
                          </button>
                        ))}
                      </div>
                    </details>
                  )
                );
              })}
            </div>
          </>
        ) : view === "bound" ? (
          <div className="cp-binding">
            <ProviderMark id={data.providerId} category={data.category} />
            <h3>{data.caption || sources[data.source]}</h3>
            <p>{data.sourceLabel || sources[data.source]}</p>
            <p>
              {data.source === "sample"
                ? "Sample only. Store it as a raw snapshot to reuse it."
                : "Reads the entire company table, including previously imported rows. Running this pipeline does not resync the provider."}
            </p>
            <button className="cp-primary" onClick={preview}>
              Preview this step
            </button>
            <button
              onClick={() => {
                setSelected(data.providerId);
                setLabel(data.caption || "");
                setTable(data.source === "sample" ? "" : data.source || "");
                setView(data.providerId ? "setup" : "catalog");
              }}
            >
              Change source
            </button>
          </div>
        ) : (
          <div className="cp-setup">
            <div className="cp-heading">
              <ProviderMark id={selected} category={provider.category} />
              <div>
                <b>{provider.name}</b>
                <p>{provider.description}</p>
              </div>
            </div>
            <label className="cp-label">
              Connection name
              <input
                maxLength={80}
                value={label}
                placeholder={provider.name}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <div className="cp-switch">
              {["setup", "table"].map((key) => (
                <button
                  key={key}
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                >
                  {key === "setup" ? "New connection" : "Synced table"}
                </button>
              ))}
            </div>
            {view === "table" ? (
              <div className="cp-binding">
                {schedule && (
                  <p>
                    Schedule · {schedule.frequency} · {schedule.entity_type}
                  </p>
                )}
                <label className="cp-label">
                  Existing Newsconseen table
                  <select
                    value={table}
                    onChange={(e) => setTable(e.target.value)}
                  >
                    <option value="">Choose a synced table</option>
                    {Object.entries(sources).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                        {scheduledKey === k ? " (scheduled)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  Use this after syncing. Includes all records in the table,
                  even those from other imports.
                </p>
                <button
                  className="cp-primary"
                  disabled={!table}
                  onClick={() => bind(table, null, sources[table])}
                >
                  <Check size={15} />
                  Use table
                </button>
              </div>
            ) : (
              <>
                <p className="cp-note">
                  {catalogData.offline && "Live service unavailable. "}Use a
                  preview to transform sample rows. Sync and import actions
                  write to Newsconseen immediately.
                </p>
                <div className="cp-form">
                  <ConnectorSetup
                    connector={provider}
                    companyId={company}
                    enterprises={enterprises}
                    onClose={() => setView("catalog")}
                    onTransformSample={(rows, name, id, detail) =>
                      bind(
                        "sample",
                        rows,
                        [detail, rows.length + " sample rows"]
                          .filter(Boolean)
                          .join(" · "),
                      )
                    }
                  />
                </div>
              </>
            )}
          </div>
        )}
      </fieldset>
      <footer>
        <button disabled={busy} onClick={remove}>
          <Trash2 size={14} />
          Remove step
        </button>
        {view !== "bound" && data.source && (
          <button onClick={() => setView("bound")}>Keep current input</button>
        )}
      </footer>
    </aside>
  );
}
