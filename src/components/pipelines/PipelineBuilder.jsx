import ApiPanel from "./ApiPanel";
import ConnectorPanel, { ProviderMark } from "./ConnectorPanel";
import React, { useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  applyEdgeChanges,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Filter,
  Merge,
  BarChart2,
  Brain,
  MapPin,
  Zap,
  Layers,
  Download,
  Globe,
  Activity,
  CheckCircle2,
  Plug,
  Table2,
  FileJson,
  Database,
  BookOpen,
  Code2,
  ListFilter,
  Warehouse,
  ChartColumn,
  Package,
  Archive,
  Trash2,
  X,
  Plus,
  Play,
  Save,
  Workflow,
} from "lucide-react";
import {
  draftKinds,
  multiInput,
  stage,
  step,
  pipeline,
  canLink,
} from "@/services/etlGraph";
import "../ETLCanvas.css";

const NODE_TYPES = {
  source: {
    label: "Data Source",
    group: "Input",
    icon: Database,
    description: "Read from a raw_* or analytics table",
    configFields: [
      {
        key: "table",
        label: "Table",
        type: "select",
        options: [
          "raw_people",
          "raw_enterprises",
          "raw_products",
          "raw_tasks",
          "raw_transactions",
          "raw_services",
          "raw_relationships",
          "raw_addresses",
          "raw_ml_predictions",
          "analytics.people_summary",
          "analytics.enterprise_summary",
          "analytics.product_summary",
          "analytics.transaction_summary",
          "analytics.task_summary",
        ],
      },
      {
        key: "filter",
        label: "Pre-filter (SQL WHERE)",
        type: "text",
        placeholder: "status = 'active'",
      },
      {
        key: "limit",
        label: "Row limit",
        type: "number",
        placeholder: "10000",
      },
    ],
  },
  connector: {
    label: "External Connector",
    group: "Input",
    icon: Globe,
    description: "Pull data from an external API or connector",
    configFields: [
      {
        key: "connector",
        label: "Connector",
        type: "select",
        options: [
          "REST API",
          "PostgreSQL",
          "MySQL",
          "MongoDB",
          "Salesforce",
          "Google Sheets",
          "Snowflake",
          "BigQuery",
          "S3",
          "SFTP",
        ],
      },
      { key: "url", label: "Connection / URL", type: "text" },
      {
        key: "auth",
        label: "Auth method",
        type: "select",
        options: ["API Key", "OAuth 2", "Basic", "None"],
      },
    ],
  },

  filter: {
    label: "Filter",
    group: "Transform",
    icon: Filter,
    description: "Keep rows matching a condition",
    configFields: [
      { key: "column", label: "Column", type: "text", placeholder: "status" },
      {
        key: "operator",
        label: "Operator",
        type: "select",
        options: [
          "=",
          "!=",
          ">",
          "<",
          ">=",
          "<=",
          "IN",
          "NOT IN",
          "IS NULL",
          "IS NOT NULL",
          "CONTAINS",
        ],
      },
      { key: "value", label: "Value", type: "text", placeholder: "active" },
    ],
  },
  join: {
    label: "Join",
    group: "Transform",
    icon: Merge,
    description: "Join two streams on a key column",
    configFields: [
      {
        key: "join_type",
        label: "Join type",
        type: "select",
        options: ["INNER", "LEFT", "RIGHT", "FULL OUTER", "CROSS"],
      },
      { key: "left_key", label: "Left key", type: "text", placeholder: "id" },
      {
        key: "right_key",
        label: "Right key",
        type: "text",
        placeholder: "person_id",
      },
      {
        key: "right_table",
        label: "Right table",
        type: "text",
        placeholder: "raw_enterprises",
      },
    ],
  },
  aggregate: {
    label: "Aggregate",
    group: "Transform",
    icon: BarChart2,
    description: "Group by columns and compute metrics",
    configFields: [
      {
        key: "group_by",
        label: "Group by (comma separated)",
        type: "text",
        placeholder: "person_type, status",
      },
      {
        key: "metrics",
        label: "Metrics (SQL expressions)",
        type: "textarea",
        placeholder:
          "COUNT(*) AS count, SUM(amount) AS revenue, AVG(amount) AS avg_amount",
      },
    ],
  },
  rename: {
    label: "Rename / Select",
    group: "Transform",
    icon: Code2,
    description: "Select, rename, or cast columns",
    configFields: [
      {
        key: "expressions",
        label: "Column expressions (SQL SELECT list)",
        type: "textarea",
        placeholder:
          "id, full_name AS name, CAST(amount AS FLOAT) AS amount_float",
      },
    ],
  },
  ml_model: {
    label: "ML Model",
    group: "Transform",
    icon: Brain,
    description: "Run an ML model over the data stream",
    configFields: [
      {
        key: "model",
        label: "Model",
        type: "select",
        options: [
          "retention-risk",
          "staffing-forecast",
          "ltv-segmentation",
          "shift-demand",
          "custom",
        ],
      },
      {
        key: "custom_endpoint",
        label: "Custom endpoint (if custom)",
        type: "text",
        placeholder: "my-model",
      },
      {
        key: "output_column",
        label: "Score column name",
        type: "text",
        placeholder: "risk_score",
      },
    ],
  },
  geo: {
    label: "Geospatial",
    group: "Transform",
    icon: MapPin,
    description: "Geocode addresses, compute distances, or cluster locations",
    configFields: [
      {
        key: "operation",
        label: "Operation",
        type: "select",
        options: [
          "Geocode addresses",
          "DBSCAN clustering",
          "Distance matrix",
          "Nearest neighbours",
          "H3 indexing",
        ],
      },
      {
        key: "address_col",
        label: "Address column",
        type: "text",
        placeholder: "address",
      },
      {
        key: "lat_col",
        label: "Lat column",
        type: "text",
        placeholder: "latitude",
      },
      {
        key: "lon_col",
        label: "Lon column",
        type: "text",
        placeholder: "longitude",
      },
    ],
  },
  llm: {
    label: "LLM Transform",
    group: "Transform",
    icon: Zap,
    description: "Apply a tenant-approved advisor prompt to each row",
    configFields: [
      {
        key: "model",
        label: "Advisor model",
        type: "select",
        options: [
          "automatic",
          "claude-sonnet-4-6",
          "claude-haiku-4-5",
          "claude-opus-4-6",
        ],
      },
      {
        key: "input_column",
        label: "Input column",
        type: "text",
        placeholder: "notes",
      },
      {
        key: "output_column",
        label: "Output column name",
        type: "text",
        placeholder: "sentiment",
      },
      {
        key: "prompt",
        label: "Prompt template",
        type: "textarea",
        placeholder:
          "Classify the sentiment of this text as positive, neutral, or negative: {{input}}",
      },
    ],
  },

  output_table: {
    label: "Write to Table",
    group: "Output",
    icon: Database,
    description: "Write results to an analytics table",
    configFields: [
      {
        key: "target",
        label: "Target table",
        type: "text",
        placeholder: "analytics.my_custom_summary",
      },
      {
        key: "mode",
        label: "Write mode",
        type: "select",
        options: ["REPLACE", "APPEND", "UPSERT"],
      },
      {
        key: "key_col",
        label: "Upsert key column (if UPSERT)",
        type: "text",
        placeholder: "id",
      },
    ],
  },
  export: {
    label: "Export",
    group: "Output",
    icon: Download,
    description: "Export results to CSV, Excel, or a webhook",
    configFields: [
      {
        key: "format",
        label: "Format",
        type: "select",
        options: ["CSV", "Excel", "JSON", "Webhook", "Email"],
      },
      {
        key: "target",
        label: "Destination",
        type: "text",
        placeholder: "email@example.com or https://webhook.url",
      },
    ],
  },
  alert: {
    label: "Alert",
    group: "Output",
    icon: Activity,
    description: "Send alerts when conditions are met",
    configFields: [
      {
        key: "channel",
        label: "Channel",
        type: "select",
        options: ["WhatsApp", "Email", "SMS", "Slack", "In-app"],
      },
      {
        key: "condition",
        label: "Condition",
        type: "text",
        placeholder: "risk_score > 0.8",
      },
      {
        key: "recipient",
        label: "Recipient",
        type: "text",
        placeholder: "+27821234567 or user@email.com",
      },
      {
        key: "message",
        label: "Message template",
        type: "textarea",
        placeholder:
          "High risk detected for {{full_name}}: score {{risk_score}}",
      },
    ],
  },
};

const types = {
  ...Object.fromEntries(
    Object.entries(NODE_TYPES)
      .filter(([key]) => !["source", "connector"].includes(key))
      .map(([key, item]) => [key, [item.label, item.icon]]),
  ),
  union: ["Union", Layers],
  validate: ["Validate fields", CheckCircle2],
  api: ["APIs", Globe],
  connector: ["Connector", Plug],
  table: ["App or master table", Table2],
  file: ["JSON file", FileJson],
  snapshot: ["Saved dataset", Database],
  Python: ["Python notebook", BookOpen],
  SQL: ["SQL query", Code2],
  Visual: ["Filter & deduplicate", ListFilter],
  warehouse: ["Data Warehouse", Warehouse],
  report: ["Reports", ChartColumn],
  products: ["Update products", Package],
  raw: ["Raw snapshot", Archive],
};
const groups = {
  source: "Extract",
  transform: "Transform",
  destination: "Load",
};
function SymbolIcon({ kind }) {
  const Icon = types[kind][1];
  return (
    <span className={"flow-symbol flow-" + stage(kind)}>
      <Icon size={17} />
    </span>
  );
}
function Block({ data, selected }) {
  const { kind } = data,
    group = stage(kind);
  const detail = draftKinds.includes(kind)
    ? "Design only"
    : data.caption ||
      (group === "source"
        ? data.source || "Choose source"
        : kind === "Python"
          ? "Python · pandas"
          : kind === "SQL"
            ? "SQLite"
            : kind === "Visual"
              ? "Prepare rows"
              : group === "transform"
                ? data.column ||
                  data.group_by ||
                  data.join_type ||
                  "Configure step"
                : kind === "products"
                  ? "Descriptions only"
                  : "New snapshot");
  return (
    <div className={"flow-card " + (selected ? "active" : "")}>
      {group !== "source" && <Handle type="target" position={Position.Left} />}
      <small>{groups[group]}</small>
      <div>
        {kind === "connector" && data.providerId ? (
          <ProviderMark id={data.providerId} category={data.category} />
        ) : (
          <SymbolIcon kind={kind} />
        )}
        <div>
          <strong>{data.providerName || types[kind][0]}</strong>
          <span title={detail}>
            {data.sourceLabel
              ? [
                  data.caption !== data.providerName ? data.caption : null,
                  data.sourceLabel,
                ]
                  .filter(Boolean)
                  .join(" / ")
              : detail}
          </span>
        </div>
      </div>
      {group !== "destination" && (
        <Handle type="source" position={Position.Right} />
      )}
    </div>
  );
}
const nodeTypes = { step: Block };
const defaults = {
  type: "smoothstep",
  markerEnd: { type: MarkerType.ArrowClosed, color: "#518b8d" },
  style: { stroke: "#518b8d", strokeWidth: 2 },
};
export default function PipelineBuilder(props) {
  return (
    <ReactFlowProvider>
      <Board {...props} />
    </ReactFlowProvider>
  );
}
function Board({
  graph,
  change,
  busy,
  run,
  save,

  previewStep,
  sources,
  datasets,
  notebooks,
  company,
  files,
  onFile,
  onConnector,
}) {
  const { nodes, edges } = graph;
  const [selected, select] = useState(null);
  const flow = useReactFlow();
  const node = nodes.find((n) => n.id === selected);
  const data = node?.data;
  const InputPanel = data?.kind === "api" ? ApiPanel : ConnectorPanel;
  const file = files[selected];
  const [search, setSearch] = useState("");
  const parents = edges
    .filter((e) => e.target === selected)
    .map((e) => nodes.find((n) => n.id === e.source))
    .filter(Boolean);
  const patch = (values) =>
    change({
      nodes: nodes.map((n) =>
        n === node ? { ...n, data: { ...data, ...values } } : n,
      ),
    });
  const fit = () =>
    setTimeout(
      () => flow.fitView({ padding: 0.18, maxZoom: 1, duration: 230 }),
      80,
    );
  function add(kind, point) {
    if (busy || !Object.hasOwn(types, kind)) return;
    const group = stage(kind);

    const last = nodes.find(
      (n) =>
        stage(n.data.kind) !== "destination" &&
        !edges.some((e) => e.source === n.id),
    );
    const end = nodes.find((n) => stage(n.data.kind) === "destination");
    const prior = end && edges.find((e) => e.target === end.id);
    const before = last || nodes.find((n) => n.id === prior?.source);
    const next = step(
      kind,
      point || {
        x: group === "source" ? 60 : before ? before.position.x + 268 : 60,
        y: before?.position.y ?? 170,
      },
    );
    let nextNodes = [...nodes, next],
      links = edges;
    const connect = (a, b) => {
      const link = { id: crypto.randomUUID(), source: a.id, target: b.id };
      if (canLink({ nodes: nextNodes, edges: links }, link))
        links = [...links, link];
    };
    if (!point) {
      if (group === "source") {
        const head = nodes.find(
          (n) =>
            stage(n.data.kind) !== "source" &&
            !edges.some((e) => e.target === n.id),
        );
        if (head) {
          next.position = { x: head.position.x - 268, y: head.position.y };
          connect(next, head);
        }
      } else {
        if (prior && group === "transform" && !last)
          links = links.filter((e) => e !== prior);
        if (before) connect(before, next);
        if (multiInput.includes(kind)) {
          const extra = nodes.find(
            (n) =>
              n !== before &&
              stage(n.data.kind) !== "destination" &&
              !edges.some((e) => e.source === n.id),
          );
          if (extra) {
            connect(extra, next);
            next.position.x = Math.max(next.position.x, extra.position.x + 268);
          }
        }
        if (end && group === "transform" && (!prior || !last)) {
          nextNodes = nextNodes.map((n) =>
            n === end
              ? {
                  ...n,
                  position: { x: next.position.x + 268, y: next.position.y },
                }
              : n,
          );
          connect(next, end);
        }
      }
      while (
        nextNodes.some(
          (n) =>
            n !== next &&
            Math.abs(n.position.x - next.position.x) < 215 &&
            Math.abs(n.position.y - next.position.y) < 115,
        )
      )
        next.position.y += 144;
    }
    change({ nodes: nextNodes, edges: links });
    select(next.id);
    fit();
  }
  const input = (key, label) => (
    <label>
      {label}
      <input
        value={data[key] || ""}
        onChange={(e) => patch({ [key]: e.target.value })}
      />
    </label>
  );
  const options = Object.entries(sources).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));
  return (
    <div className="flow-editor">
      <div className="flow-bar">
        <Workflow size={18} />
        <strong>Pipeline Builder</strong>
        <input
          disabled={busy}
          aria-label="Pipeline name"
          value={graph.name}
          onChange={(e) => change({ name: e.target.value })}
        />
        <button disabled={busy} onClick={save}>
          <Save size={15} />
          Save version
        </button>
        <button className="flow-run" disabled={busy} onClick={run}>
          <Play size={14} />
          {busy ? "Working…" : "Run preview"}
        </button>
      </div>
      <div className="flow-body">
        <aside className="flow-library">
          <h3>Steps</h3>
          <input
            className="flow-search"
            placeholder="Find a step"
            aria-label="Find a step"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <p>Click to add or drag to place</p>
          {Object.entries(groups).map(([group, label]) => (
            <div key={group}>
              <small>{label}</small>
              {Object.entries(types)
                .filter(
                  ([k, [label]]) =>
                    stage(k) === group &&
                    label.toLowerCase().includes(search.toLowerCase()),
                )
                .map(([kind, [name]]) => (
                  <button
                    key={kind}
                    draggable={!busy}
                    disabled={busy}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/etl-step", kind)
                    }
                    onClick={() => add(kind)}
                  >
                    <SymbolIcon kind={kind} />
                    {name}
                    {draftKinds.includes(kind) && <sup>Draft</sup>}
                    <Plus size={13} />
                  </button>
                ))}
            </div>
          ))}
        </aside>
        <div
          className="flow-board"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            add(
              e.dataTransfer.getData("application/etl-step"),
              flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
            );
          }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            defaultEdgeOptions={defaults}
            fitView
            fitViewOptions={{ maxZoom: 1, padding: 0.17 }}
            minZoom={0.15}
            maxZoom={2}
            onNodesChange={(changes) => {
              if (!busy)
                change(
                  { nodes: applyNodeChanges(changes, nodes) },
                  changes.every((c) => c.type !== "remove"),
                );
            }}
            onEdgesChange={(changes) => {
              if (!busy)
                change(
                  { edges: applyEdgeChanges(changes, edges) },
                  changes.every((c) => c.type !== "remove"),
                );
            }}
            onConnect={(link) => {
              if (!busy)
                change({
                  edges: [...edges, { ...link, id: crypto.randomUUID() }],
                });
            }}
            isValidConnection={(link) => canLink(graph, link)}
            nodesDraggable={!busy}
            nodesConnectable={!busy}
            onNodeClick={(_, n) => {
              select(n.id);
            }}
            onPaneClick={() => {
              select(null);
            }}
            onEdgeDoubleClick={(_, edge) => {
              if (!busy)
                change({ edges: edges.filter((e) => e.id !== edge.id) });
            }}
            deleteKeyCode={["Backspace", "Delete"]}
          >
            <Background gap={20} size={1.4} color="#bacbd5" />
            <Controls showInteractive={false} />
          </ReactFlow>
          {!nodes.length && (
            <div className="flow-empty">
              <Workflow size={36} />
              <h2>Build a data pipeline</h2>
              <p>
                Drag a source here, then connect steps using the dots on their
                sides.
              </p>
              <button
                disabled={busy}
                onClick={() => {
                  change(
                    pipeline(graph.name, [
                      ["connector"],
                      ["Python"],
                      ["warehouse"],
                    ]),
                  );
                  fit();
                }}
              >
                Start with Connector → Python → Warehouse
              </button>
            </div>
          )}
          {nodes.length > 0 && (
            <div className="flow-hint">
              Drag between dots to connect · Double-click a line to disconnect
            </div>
          )}
        </div>
        {["api", "connector"].includes(data?.kind) && (
          <InputPanel
            key={selected}
            company={company}
            data={data}
            busy={busy}
            sources={sources}
            patch={patch}
            attach={(rows, name, binding) => {
              onConnector(selected, rows, name);
              patch(binding);
            }}
            preview={() => previewStep(selected)}
            refit={fit}
            close={() => {
              select(null);
              fit();
            }}
            remove={() => {
              change({
                nodes: nodes.filter((n) => n !== node),
                edges: edges.filter(
                  (e) => e.source !== selected && e.target !== selected,
                ),
              });
              select(null);
              fit();
            }}
          />
        )}
        {data && !["api", "connector"].includes(data.kind) && (
          <aside className="flow-settings">
            <div>
              <SymbolIcon kind={data.kind} />
              <h3>{types[data.kind][0]}</h3>
              <button
                aria-label="Close settings"
                onClick={() => {
                  select(null);

                  fit();
                }}
              >
                <X size={17} />
              </button>
            </div>

            <fieldset disabled={busy}>
              {draftKinds.includes(data.kind) ? (
                <p role="status">
                  Design only. This step can be saved but cannot run yet.
                </p>
              ) : (
                <button
                  className="flow-run"
                  onClick={() => previewStep(selected)}
                >
                  Preview this step
                </button>
              )}
              {multiInput.includes(data.kind) && (
                <>
                  <p>
                    Connect up to two inputs. First = source, second = second.
                  </p>
                  {parents.map((n, i) => (
                    <p key={n.id}>
                      {i ? "Right" : "Left"} -{" "}
                      {n.data.caption || n.data.source || n.data.kind}
                    </p>
                  ))}
                  {parents.length === 2 && (
                    <button
                      onClick={() =>
                        change({
                          edges: [
                            ...edges.filter((e) => e.target !== selected),
                            ...edges
                              .filter((e) => e.target === selected)
                              .reverse(),
                          ],
                        })
                      }
                    >
                      Swap inputs
                    </button>
                  )}
                </>
              )}
              {data.kind === "validate" &&
                input("fields", "Required columns (comma separated)")}
              {data.kind === "table" && data.legacyTable && (
                <p>
                  Original table: {data.legacyTable}. Confirm the mapped source
                  before running.
                </p>
              )}
              {(data.kind === "table"
                ? NODE_TYPES.source.configFields.slice(1)
                : data.kind === "connector"
                  ? []
                  : NODE_TYPES[data.kind]?.configFields || []
              )
                .filter(
                  (field) => field.key !== "right_table" || parents.length < 2,
                )
                .map((field) => {
                  const props = {
                    value: data[field.key] ?? "",
                    onChange: (e) => patch({ [field.key]: e.target.value }),
                    placeholder: field.placeholder,
                  };
                  return (
                    <label key={field.key}>
                      {field.label}
                      {field.type === "select" ? (
                        <select {...props}>
                          <option value="">Choose</option>
                          {field.options.map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      ) : field.type === "textarea" ? (
                        <textarea {...props} />
                      ) : (
                        <input type={field.type} {...props} />
                      )}
                    </label>
                  );
                })}
              {["table", "snapshot"].includes(data.kind) && (
                <label>
                  Source
                  <select
                    value={data.source}
                    onChange={(e) =>
                      patch({
                        source: e.target.value,
                        caption: e.target.selectedOptions[0].text,
                      })
                    }
                  >
                    <option value="">Choose source</option>
                    {data.kind === "snapshot"
                      ? datasets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {new Date(a.created_at).toLocaleString()}
                          </option>
                        ))
                      : options}
                  </select>
                </label>
              )}
              {data.kind === "file" && (
                <label>
                  JSON array · up to 4.5 MB
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => onFile(e.target.files[0], selected)}
                  />
                  {file?.name}
                </label>
              )}
              {data.kind === "Visual" && (
                <>
                  {input("field", "Filter column")}
                  {input("contains", "Contains")}
                  {input("unique", "Keep first by column")}
                </>
              )}
              {["Python", "SQL"].includes(data.kind) && (
                <>
                  <label>
                    Additional table
                    <select
                      value={data.join}
                      onChange={(e) => patch({ join: e.target.value })}
                    >
                      <option value="">None</option>
                      {options}
                    </select>
                  </label>
                  {data.kind === "Python" && (
                    <label>
                      Link Query Builder notebook
                      <select
                        value={data.notebookId || ""}
                        onChange={(e) => {
                          const n = notebooks.find(
                            (n) => String(n.id) === e.target.value,
                          );
                          patch({
                            notebookId: n?.id || "",
                            caption: n?.name || "",
                            script: n ? "" : "output = df.copy()",
                          });
                        }}
                      >
                        <option value="">Choose a local notebook</option>
                        {notebooks.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <p>
                    {data.kind === "Python"
                      ? "Use df for incoming rows. Set output to a DataFrame."
                      : "Query the source table with SQLite."}{" "}
                    {data.join &&
                      "Additional table: " +
                        (data.join === "persons" ? "people" : data.join)}
                  </p>
                  <textarea
                    spellCheck={false}
                    aria-label={data.kind + " script"}
                    readOnly={!!data.notebookId}
                    value={
                      data.notebookId
                        ? notebooks
                            .find((n) => n.id === data.notebookId)
                            ?.cells.filter((c) => c.type === "code")
                            .map((c) => c.source)
                            .join("\n\n") ||
                          "Local notebook missing. Choose another."
                        : data.script
                    }
                    onChange={(e) => patch({ script: e.target.value })}
                  />
                  <p>
                    Review code before running. Linked notebooks use the latest
                    local version on this device. Inline scripts are saved with
                    snapshots.
                  </p>
                </>
              )}
              {stage(data.kind) === "destination" && (
                <p>
                  {data.kind === "products"
                    ? "Review changes to existing product descriptions by id before applying."
                    : data.kind === "raw"
                      ? "Connect directly to the source to preserve original rows."
                      : "Approve the preview to create a new snapshot."}
                </p>
              )}
              <button
                className="flow-remove"
                onClick={() => {
                  change({
                    nodes: nodes.filter((n) => n !== node),
                    edges: edges.filter(
                      (e) => e.source !== selected && e.target !== selected,
                    ),
                  });
                  select(null);
                  fit();
                }}
              >
                <Trash2 size={14} /> Remove step
              </button>
            </fieldset>
          </aside>
        )}
      </div>
    </div>
  );
}
