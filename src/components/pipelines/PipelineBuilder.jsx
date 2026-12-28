import { hints, SourcePicker, FileFields } from "./SourceFields";
import "./Extract.css";
import WebInput from "./WebInput";
import ApiPanel from "./ApiPanel";
import ConnectorPanel, { ProviderMark } from "./ConnectorPanel";
import React, { useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  NodeToolbar,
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
  FolderOpen,
  Earth,
  HardDrive,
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
  Undo2,
  Redo2,
  Pencil,
  CopyPlus,
  MoreHorizontal,
  Unlink,
  TextCursorInput,
  Copy,
  ClipboardPaste,
} from "lucide-react";
import {
  draftKinds,
  multiInput,
  stage,
  step,
  pipeline,
  canLink,
  linkError,
  inputName,
  isPython,
  inputLimits,
  connectedScript,
} from "@/services/etlGraph";
import { displayEdges, edgeUnderPointer } from "./Connections";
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
  web: ["Web", Earth],
  connector: ["Connectors", Plug],
  file: ["Files", FolderOpen],
  database: ["Database", Database],
  table: ["App or master table", Table2],
  warehouseInput: ["Data Warehouse", Warehouse],
  pythonInput: ["Python Notebook", BookOpen],
  snapshot: ["Saved dataset", HardDrive],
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
    <span data-kind={kind} className={"flow-symbol flow-" + stage(kind)}>
      <Icon size={17} />
    </span>
  );
}
function Block({ data, selected }) {
  const { kind } = data,
    group = isPython(kind) && !data.connectedInput ? "source" : stage(kind);
  const detail = draftKinds.includes(kind)
    ? "Design only"
    : data.caption ||
      (group === "source"
        ? isPython(kind)
          ? "Generate with pandas"
          : kind === "web"
            ? "Website or download"
            : data.source || "Choose source"
        : isPython(kind)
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
      {inputLimits(data)[1] > 0 && (
        <Handle
          type="target"
          position={Position.Left}
          data-reason={data.linkIssue}
          title={data.linkIssue || "Input · drop a connection here"}
          className={
            data.linkIssue === undefined
              ? ""
              : data.linkIssue
                ? "blocked"
                : "available"
          }
        />
      )}
      <small>
        {groups[group]} {data.runState && " · " + data.runState}
      </small>
      <div>
        {["database", "connector"].includes(kind) && data.providerId ? (
          <ProviderMark id={data.providerId} category={data.category} />
        ) : (
          <SymbolIcon kind={kind} />
        )}
        <div>
          <strong>{data.alias || data.providerName || types[kind][0]}</strong>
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
        <Handle
          type="source"
          position={Position.Right}
          title="Output · drag to an input or empty space"
        />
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
  execution = {}, workspaceView, onWorkspaceView,
  change: commit,
  onCloneInputs,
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
  onApiPreview,
  inputFor,
}) {
  const { nodes, edges } = graph;
  const [linkStart, setLinkStart] = useState(null);
  const [notice, setNotice] = useState("");
  const [suggest, setSuggest] = useState(null);
  const [hover, setHover] = useState(null);
  const [selected,select]=useState(workspaceView?.selected||null);
  React.useEffect(()=>{onWorkspaceView?.({selected})},[selected]);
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

  const board = React.useRef(null);
  const undo = React.useRef([]),
    redo = React.useRef([]);
  const clipboard = React.useRef(null),
    reconnecting = React.useRef(null);
  const typing = React.useRef(null);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const picked = nodes.filter((n) => n.selected);
  const active = picked[0];
  const lines = edges.filter((e) => e.selected);
  function dismiss() {
    setNotice("");
    setSuggest(null);
    setMenu(false);
    setRenaming(false);
    select(null);
    board.current?.focus({ preventScroll: true });
  }
  function change(values, layout = false, field = null) {
    if (busy) return;
    if (!layout) {
      const now = Date.now();
      if (
        !field ||
        typing.current?.field !== field ||
        (field !== "drag" && now - typing.current.time > 650)
      ) {
        undo.current.push(graph);
        if (undo.current.length > 80) undo.current.shift();
      }
      typing.current = { field, time: now };
      redo.current = [];
    }
    commit(values, layout);
  }
  function travel(from, to) {
    if (busy || !from.current.length) return;
    to.current.push(graph);
    typing.current = null;
    dismiss();
    const state = from.current.pop();
    commit({
      ...state,
      nodes: state.nodes.map((n) => ({ ...n, dragging: false })),
    });
  }
  function pick(all = false, id = null) {
    change(
      {
        nodes: nodes.map((n) => ({ ...n, selected: all || n.id === id })),
        edges: edges.map((e) => ({ ...e, selected: false })),
      },
      true,
    );
  }
  function erase(disconnect = false) {
    const ids = new Set(picked.map((n) => n.id));
    if (!ids.size && !lines.length) return;
    dismiss();
    change({
      nodes: disconnect ? nodes : nodes.filter((n) => !ids.has(n.id)),
      edges: edges.filter(
        (e) => !e.selected && !ids.has(e.source) && !ids.has(e.target),
      ),
    });
  }
  function insertTransform(kind, edge = lines[0], existing) {
    setHover(null);
    if (!edge || !types[kind]) return;
    if (nodes.find((n) => n.id === edge.target)?.data.kind === "raw") {
      setNotice("Raw snapshots must connect directly to the extract step.");
      return;
    }
    if (stage(kind) !== "transform" || draftKinds.includes(kind)) {
      setNotice("Drop a transformation on a connection.");
      return;
    }
    dismiss();
    const from = nodes.find((n) => n.id === edge.source).position;
    const to = nodes.find((n) => n.id === edge.target).position;
    const horizontal = to.x - from.x >= 215;
    const gap = horizontal ? Math.max(0, 536 - (to.x - from.x)) : 0;
    const next = step(kind, {
      x: horizontal ? from.x + 268 : (from.x + to.x) / 2,
      y: (from.y + to.y) / 2,
    });
    if (existing) {
      next.id = existing.id;
      next.data = existing.data;
    }
    const shifted = nodes
      .filter((n) => n.id !== existing?.id)
      .map((n) =>
        gap && n.position.x >= to.x
          ? { ...n, position: { ...n.position, x: n.position.x + gap } }
          : n,
      );
    while (
      shifted.some(
        (n) =>
          Math.abs(n.position.x - next.position.x) < 220 &&
          Math.abs(n.position.y - next.position.y) < 110,
      )
    )
      next.position.y += 125;
    const placed = shifted.map((n) => ({ ...n, selected: false }));
    placed.splice(existing ? nodes.indexOf(existing) : nodes.length, 0, {
      ...existing,
      ...next,
      dragging: false,
      selected: true,
    });
    change({
      nodes: placed,
      edges: edges.flatMap((e) =>
        e.id !== edge.id
          ? [e]
          : [
              { id: crypto.randomUUID(), source: e.source, target: next.id },
              { ...e, source: next.id, selected: false },
            ],
      ),
    });
    select(next.id);
    fit();
  }
  function capture() {
    if (!picked.length) return null;
    const ids = new Set(picked.map((n) => n.id));
    return {
      nodes: picked,
      edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
    };
  }
  function paste(group) {
    if (!group || busy) return;
    const ids = new Map(group.nodes.map((n) => [n.id, crypto.randomUUID()]));
    let dy = 120;
    while (
      group.nodes.some((n) =>
        nodes.some(
          (m) =>
            Math.abs(m.position.x - n.position.x) < 215 &&
            Math.abs(m.position.y - n.position.y - dy) < 100,
        ),
      )
    )
      dy += 120;
    const copies = group.nodes.map((n) => ({
      ...n,
      id: ids.get(n.id),
      selected: true,
      position: { ...n.position, y: n.position.y + dy },
      data: structuredClone(n.data),
    }));
    const links = group.edges.map((e) => ({
      ...e,
      id: crypto.randomUUID(),
      source: ids.get(e.source),
      target: ids.get(e.target),
      selected: false,
    }));
    onCloneInputs(ids);
    dismiss();
    change({
      nodes: [...nodes.map((n) => ({ ...n, selected: false })), ...copies],
      edges: [...edges.map((e) => ({ ...e, selected: false })), ...links],
    });
    fit();
  }
  function keys(e) {
    if (
      busy ||
      e.target.closest(
        "input,textarea,select,[contenteditable],aside,dialog",
      ) ||
      e.altKey
    )
      return;
    const mod = e.ctrlKey || e.metaKey;
    const actions = mod
      ? {
          z: () => (e.shiftKey ? travel(redo, undo) : travel(undo, redo)),
          y: () => travel(redo, undo),
          a: () => {
            dismiss();
            pick(true);
          },
          d: () => paste(capture()),
          c: () => {
            if (active) clipboard.current = capture();
          },
          v: () => paste(clipboard.current),
        }
      : {
          delete: () => erase(),
          backspace: () => erase(),
          escape: () => {
            dismiss();
            pick();
          },
          f2: () => {
            if (picked.length === 1) {
              setMenu(false);
              setRenaming(true);
            }
          },
        };
    const key = e.key.toLowerCase();
    if (Object.hasOwn(actions, key)) {
      e.preventDefault();
      e.stopPropagation();
      actions[key]();
    }
  }
  const patch = (values) =>
    change(
      {
        nodes: nodes.map((n) =>
          n === node ? { ...n, data: { ...data, ...values } } : n,
        ),
      },
      false,
      selected + ":" + Object.keys(values).join(","),
    );
  const fit = () =>
    setTimeout(
      () => flow.fitView({ padding: 0.18, maxZoom: 1, duration: 230 }),
      80,
    );
  function add(kind, point, upstream) {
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
    if (
      !point &&
      !upstream &&
      prior &&
      !last &&
      group === "transform" &&
      end.data.kind === "raw"
    ) {
      setNotice("Raw snapshots must connect directly to the extract step.");
      return;
    }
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
    if (upstream) {
      next.position = point || {
        x: upstream.position.x + 268,
        y: upstream.position.y,
      };
      connect(upstream, next);
      while (
        nodes.some(
          (n) =>
            Math.abs(n.position.x - next.position.x) < 215 &&
            Math.abs(n.position.y - next.position.y) < 115,
        )
      )
        next.position.y += 144;
    } else if (!point) {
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
    dismiss();
    change({
      nodes: nextNodes.map((n) => ({ ...n, selected: n.id === next.id })),
      edges: links.map((e) => ({ ...e, selected: false })),
    });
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
    <div className="flow-editor" onKeyDownCapture={keys}>
      <div className="flow-bar">
        <Workflow size={18} />
        <strong>Pipeline Builder</strong>
        <input
          disabled={busy}
          aria-label="Pipeline name"
          value={graph.name}
          onChange={(e) => change({ name: e.target.value }, false, "name")}
        />
        <button
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          disabled={busy || !undo.current.length}
          onClick={() => travel(undo, redo)}
        >
          <Undo2 size={16} />
        </button>
        <button
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          disabled={busy || !redo.current.length}
          onClick={() => travel(redo, undo)}
        >
          <Redo2 size={16} />
        </button>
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
          <p>Drag steps onto the canvas or a line</p>
          {Object.entries(groups).map(([group, label]) => (
            <div key={group}>
              <small>{label}</small>
              {Object.entries(types)
                .filter(
                  ([k, [label]]) =>
                    k !== "pythonInput" &&
                    stage(k) === group &&
                    (label + " " + (hints[k] || ""))
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                )
                .map(([kind, [name]]) => (
                  <button
                    key={kind}
                    data-source={hints[kind] ? kind : undefined}
                    aria-label={name}
                    draggable={!busy}
                    disabled={busy}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/etl-step", kind)
                    }
                    onClick={() => add(kind)}
                  >
                    <SymbolIcon kind={kind} />
                    <span className="step-title" data-hint={hints[kind]}>
                      {name}
                    </span>
                    {draftKinds.includes(kind) && <sup>Draft</sup>}
                    <Plus size={13} />
                  </button>
                ))}
            </div>
          ))}
        </aside>
        <div
          className="flow-board"
          ref={board}
          tabIndex={-1}
          onDragOver={(e) => {
            e.preventDefault();
            setHover(edgeUnderPointer(e, board.current));
          }}
          onDragLeave={(e) => {
            if (!board.current.contains(e.relatedTarget)) setHover(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setHover(null);
            const hit = edges.find(
              (edge) => edge.id === edgeUnderPointer(e, board.current),
            );
            if (hit)
              return insertTransform(
                e.dataTransfer.getData("application/etl-step"),
                hit,
              );
            add(
              e.dataTransfer.getData("application/etl-step"),
              flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
            );
          }}
        >
          <ReactFlow
            nodes={nodes.map((n) => ({
              ...n,
              data: {
                ...n.data,
                runState: execution[n.id]?.status,
                connectedInput: edges.some((e) => e.target === n.id),
                linkIssue: linkStart
                  ? linkError(
                      {
                        nodes,
                        edges: edges.filter(
                          (e) => e.id !== reconnecting.current,
                        ),
                      },
                      { source: linkStart, target: n.id },
                    )
                  : undefined,
              },
            }))}
            edges={displayEdges(graph, execution, hover)}
            connectionRadius={26}
            connectionLineStyle={{ stroke: "#1671cd", strokeWidth: 2.5 }}
            onConnectStart={(_, start) => {
              setNotice("");
              setSuggest(null);
              if (start.handleType === "source") setLinkStart(start.nodeId);
            }}
            onConnectEnd={(event, state) => {
              setLinkStart(null);
              if (state.isValid || reconnecting.current || !state.fromNode)
                return;
              const p = event.changedTouches?.[0] || event;
              const el = document.elementFromPoint(p.clientX, p.clientY);
              const target =
                state.toNode?.id ||
                el?.closest(".react-flow__node")?.getAttribute("data-id");
              const source = state.fromNode.id;
              if (target) {
                const link =
                  state.fromHandle.type === "source"
                    ? { source, target }
                    : { source: target, target: source };
                setNotice(
                  linkError(graph, link) || "Drop on the connection circle.",
                );
                return;
              }
              if (
                state.fromHandle.type === "source" &&
                el?.closest(".react-flow__pane") &&
                board.current.contains(el)
              ) {
                const point = flow.screenToFlowPosition({
                  x: p.clientX,
                  y: p.clientY,
                });
                setSuggest({ source, point: { x: point.x, y: point.y - 40 } });
              }
            }}
            nodeTypes={nodeTypes}
            defaultEdgeOptions={defaults}
            fitView={!workspaceView?.viewport}
            defaultViewport={workspaceView?.viewport||{x:0,y:0,zoom:1}}
            onMoveEnd={(_,viewport)=>onWorkspaceView?.({viewport})}
            fitViewOptions={{ maxZoom: 1, padding: 0.17 }}
            minZoom={0.15}
            maxZoom={2}

            onNodesChange={(changes) => {
              const move = changes.some(
                (c) => c.type === "position" && c.dragging !== false,
              );
              change(
                { nodes: applyNodeChanges(changes, nodes) },
                !move,
                move ? "drag" : null,
              );
            }}
            onNodeDrag={(event, n) => {
              if (
                stage(n.data.kind) === "transform" &&
                !edges.some((e) => e.source === n.id || e.target === n.id)
              )
                setHover(edgeUnderPointer(event, board.current));
            }}
            onNodeDragStop={(event, n, group) => {
              typing.current = null;
              setHover(null);
              const edge = edges.find(
                (e) => e.id === edgeUnderPointer(event, board.current),
              );
              if (
                edge &&
                group.length === 1 &&
                stage(n.data.kind) === "transform" &&
                !edges.some((e) => e.source === n.id || e.target === n.id)
              )
                insertTransform(
                  n.data.kind,
                  edge,
                  nodes.find((item) => item.id === n.id),
                );
            }}
            onEdgesChange={(changes) =>
              change({ edges: applyEdgeChanges(changes, edges) }, true)
            }
            onConnect={(link) => {
              if (canLink(graph, link))
                change({
                  edges: [...edges, { ...link, id: crypto.randomUUID() }],
                });
            }}
            onReconnectStart={(_, edge) => {
              reconnecting.current = edge.id;
            }}
            onReconnectEnd={(_, edge, side, state) => {
              if (!state.isValid && state.toNode) {
                const link =
                  state.fromHandle.type === "source"
                    ? { source: state.fromNode.id, target: state.toNode.id }
                    : { source: state.toNode.id, target: state.fromNode.id };
                setNotice(
                  linkError(
                    { nodes, edges: edges.filter((e) => e.id !== edge.id) },
                    link,
                  ),
                );
              }
              reconnecting.current = null;
            }}
            onReconnect={(edge, link) => {
              if (
                canLink(
                  { nodes, edges: edges.filter((e) => e.id !== edge.id) },
                  link,
                )
              )
                change({
                  edges: edges.map((e) =>
                    e.id === edge.id ? { ...e, ...link } : e,
                  ),
                });
            }}
            edgesReconnectable={!busy}
            isValidConnection={(link) =>
              canLink(
                {
                  nodes,
                  edges: edges.filter((e) => e.id !== reconnecting.current),
                },
                link,
              )
            }
            nodesDraggable={!busy}
            nodesConnectable={!busy}
            onNodeClick={() => dismiss()}
            onNodeDoubleClick={(_, n) => select(n.id)}
            onNodeContextMenu={(event, n) => {
              event.preventDefault();
              dismiss();
              if (!n.selected) pick(false, n.id);
              setMenu(true);
            }}
            onPaneClick={dismiss}
            onEdgeClick={dismiss}

            multiSelectionKeyCode={["Control", "Meta", "Shift"]}
            deleteKeyCode={null}
          >
            {active && !busy && (
              <NodeToolbar
                nodeId={picked.map((n) => n.id)}
                isVisible
                offset={10}
              >
                <div
                  className="step-tools nodrag nopan"
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  {renaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const alias = new FormData(e.currentTarget)
                          .get("alias")
                          .trim();
                        change({
                          nodes: nodes.map((n) =>
                            n === active
                              ? { ...n, data: { ...n.data, alias } }
                              : n,
                          ),
                        });
                        dismiss();
                      }}
                    >
                      <input
                        autoFocus
                        aria-label="Step name"
                        name="alias"
                        maxLength={60}
                        defaultValue={
                          active.data.alias ||
                          active.data.providerName ||
                          types[active.data.kind][0]
                        }
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") dismiss();
                        }}
                      />
                      <button>Apply</button>
                    </form>
                  ) : (
                    <>
                      {picked.length === 1 ? (
                        <>
                          <button
                            title="Edit step"
                            onClick={() => {
                              setMenu(false);
                              select(active.id);
                            }}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            title="Preview step"
                            disabled={draftKinds.includes(active.data.kind)}
                            onClick={() => previewStep(active.id)}
                          >
                            <Play size={15} />
                          </button>
                        </>
                      ) : (
                        <b>{picked.length} steps</b>
                      )}
                      <button
                        title="Duplicate selection"
                        onClick={() => paste(capture())}
                      >
                        <CopyPlus size={15} />
                      </button>
                      <button
                        title="More actions"
                        onClick={() => setMenu(!menu)}
                      >
                        <MoreHorizontal size={16} />
                      </button>
                      <button
                        title="Delete selection"
                        className="step-danger"
                        onClick={() => erase()}
                      >
                        <Trash2 size={15} />
                      </button>
                      {menu && (
                        <section>
                          {picked.length === 1 && (
                            <button onClick={() => setRenaming(true)}>
                              <TextCursorInput size={14} />
                              Rename
                            </button>
                          )}
                          <button
                            onClick={() => {
                              clipboard.current = capture();
                              dismiss();
                            }}
                          >
                            <Copy size={14} />
                            Copy
                          </button>
                          <button
                            disabled={!clipboard.current}
                            onClick={() => paste(clipboard.current)}
                          >
                            <ClipboardPaste size={14} />
                            Paste
                          </button>
                          <button onClick={() => erase(true)}>
                            <Unlink size={14} />
                            Disconnect
                          </button>
                        </section>
                      )}
                    </>
                  )}
                </div>
              </NodeToolbar>
            )}
            {(notice || suggest) && (
              <div className="line-tools nodrag nopan" role="status">
                {notice || (
                  <select
                    aria-label="Connect a step"
                    value=""
                    onChange={(e) =>
                      add(
                        e.target.value,
                        suggest.point,
                        nodes.find((n) => n.id === suggest.source),
                      )
                    }
                  >
                    <option value="" disabled>
                      Connect a step…
                    </option>
                    {Object.entries(types)
                      .filter(
                        ([kind]) =>
                          kind !== "pythonInput" &&
                          !draftKinds.includes(kind) &&
                          canLink(
                            {
                              nodes: [
                                ...nodes,
                                { id: "new-step", data: { kind } },
                              ],
                              edges,
                            },
                            { source: suggest.source, target: "new-step" },
                          ),
                      )
                      .map(([kind, [name]]) => (
                        <option key={kind} value={kind}>
                          {name}
                        </option>
                      ))}
                  </select>
                )}
                <button aria-label="Dismiss" onClick={dismiss}>
                  <X size={15} />
                </button>
              </div>
            )}
            {!suggest && !notice && !active && lines.length > 0 && !busy && (
              <div className="line-tools nodrag nopan">
                {lines.length === 1 &&
                  nodes.find((n) => n.id === lines[0].target)?.data.kind !==
                    "raw" && (
                    <select
                      value=""
                      aria-label="Insert transform"
                      onChange={(e) => insertTransform(e.target.value)}
                    >
                      <option disabled value="">
                        Insert transform...
                      </option>
                      {Object.keys(types)
                        .filter(
                          (k) =>
                            k !== "pythonInput" &&
                            stage(k) === "transform" &&
                            !draftKinds.includes(k),
                        )
                        .map((k) => (
                          <option key={k} value={k}>
                            {types[k][0]}
                          </option>
                        ))}
                    </select>
                  )}
                <button className="step-unlink" onClick={() => erase()}>
                  <Unlink size={14} />
                  Remove connection
                </button>
              </div>
            )}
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
              Drag right circle to left circle &middot; Drop on a line to insert
            </div>
          )}
        </div>
        {["api", "connector", "database"].includes(data?.kind) && (
          <InputPanel
            key={selected}
            company={company}
            data={data}
            busy={busy}
            sources={sources}
            patch={patch}
            upstream={inputFor(selected)}
            chain={() => add("api", null, node)}
            onApiPreview={(values, result, rows) =>
              onApiPreview(selected, values, result, rows)
            }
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
        {data && !["api", "connector", "database"].includes(data.kind) && (
          <aside
            key={selected}
            className="flow-settings"
            data-extract={hints[data.kind] ? "yes" : undefined}
          >
            <div>
              <SymbolIcon kind={data.kind} />
              <h3>
                {types[data.kind][0]}
                {hints[data.kind] && <small>{hints[data.kind]}</small>}
              </h3>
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
                  className="flow-run source-preview"
                  disabled={
                    hints[data.kind] &&
                    (data.source === "file" ? !file : !data.source)
                  }
                  onClick={() => previewStep(selected)}
                >
                  Preview this step
                </button>
              )}
              {multiInput.includes(data.kind) && (
                <>
                  <p>
                    {data.kind === "join"
                      ? "Connect left and right inputs."
                      : data.kind === "union"
                        ? "Connect at least two inputs to stack rows."
                        : "Drag an output to the left circle. Inputs are named in connection order."}
                  </p>
                  {parents.map((n, i) => (
                    <p key={n.id}>
                      {data.kind === "join"
                        ? i
                          ? "Right"
                          : "Left"
                        : inputName(i)}{" "}
                      -{" "}
                      {n.data.alias ||
                        n.data.caption ||
                        n.data.source ||
                        n.data.kind}
                      {parents.length > 2 && i > 0 && (
                        <button
                          aria-label={"Move " + inputName(i) + " up"}
                          onClick={() => {
                            const order = edges.filter(
                              (e) => e.target === selected,
                            );
                            [order[i - 1], order[i]] = [order[i], order[i - 1]];
                            change({
                              edges: [
                                ...edges.filter((e) => e.target !== selected),
                                ...order,
                              ],
                            });
                          }}
                        >
                          Move up
                        </button>
                      )}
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
              {["table", "snapshot", "warehouseInput"].includes(data.kind) && (
                <SourcePicker {...{ data, sources, datasets, patch }} />
              )}
              {data.kind === "web" && (
                <WebInput
                  key={selected}
                  file={file}
                  attach={(f) => {
                    onFile(f, selected);
                    patch({ sheet: "", caption: f.name });
                  }}
                />
              )}
              {["file", "web"].includes(data.kind) && (
                <FileFields
                  {...{ data, file, patch }}
                  attach={(f) => {
                    onFile(f, selected);
                    patch({ sheet: "", caption: f?.name || "" });
                  }}
                />
              )}
              {data.kind === "Visual" && (
                <>
                  {input("field", "Filter column")}
                  {input("contains", "Contains")}
                  {input("unique", "Keep first by column")}
                </>
              )}
              {["Python", "SQL", "pythonInput"].includes(data.kind) && (
                <>
                  <label>
                    {isPython(data.kind) && !parents.length
                      ? "Optional source table"
                      : "Additional table"}
                    <select
                      value={data.join}
                      onChange={(e) => patch({ join: e.target.value })}
                    >
                      <option value="">None</option>
                      {options}
                    </select>
                  </label>
                  {data.kind !== "SQL" && (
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
                            script: n ? "" : step(data.kind, {}).data.script,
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
                    {isPython(data.kind)
                      ? parents.length
                        ? 'Use df for the first input and get_table("second") or get_table("input_3") for others. Set output to a DataFrame.'
                        : "Generate a pandas DataFrame in output, choose a table for df, or connect an input."
                      : "Query source, second, input_3 and subsequent tables with SQLite."}{" "}
                    {data.join &&
                      "Additional table: " +
                        (data.join === "persons" ? "people" : data.join)}
                  </p>
                  {isPython(data.kind) && !data.notebookId && (
                    <label>
                      Insert code at end
                      <select
                        value=""
                        onChange={(e) =>
                          patch({
                            script:
                              (parents.length
                                ? connectedScript(data)
                                : data.script) +
                              "\n" +
                              e.target.value,
                          })
                        }
                      >
                        <option disabled value="">
                          Choose a pandas example
                        </option>
                        <option value="output = df.head(100).copy()">
                          First 100 source rows
                        </option>
                        <option value="output = df.drop_duplicates()">
                          Remove duplicates
                        </option>
                        <option value="output = pd.DataFrame(dict(column=df.columns, missing=df.isna().sum().values))">
                          Count missing values
                        </option>
                      </select>
                    </label>
                  )}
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
                        : parents.length
                          ? connectedScript(data)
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
