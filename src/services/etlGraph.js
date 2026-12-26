export const stage = (kind) =>
  [
    "api",
    "web",
    "database",
    "warehouseInput",
    "connector",
    "table",
    "file",
    "snapshot",
  ].includes(kind)
    ? "source"
    : [
          "pythonInput",
          "Python",
          "Visual",
          "SQL",
          "filter",
          "join",
          "aggregate",
          "rename",
          "ml_model",
          "geo",
          "llm",
          "union",
          "validate",
        ].includes(kind)
      ? "transform"
      : "destination";

const exampleScript = 'output = pd.DataFrame([{"example": 1}])';
export function connectedScript(data) {
  return data.kind === "pythonInput" && data.script === exampleScript
    ? "output = df.copy()"
    : data.script;
}
export function step(kind, position, settings = {}) {
  const data = {
    kind,
    source:
      kind === "pythonInput"
        ? "notebook"
        : ["web", "file"].includes(kind)
          ? "file"
          : kind === "table"
            ? "products"
            : "",
    field: "",
    contains: "",
    unique: "",
    join: "",
    script:
      kind === "pythonInput"
        ? exampleScript
        : kind === "SQL"
          ? "SELECT * FROM source"
          : "output = df.copy()",
    ...settings,
  };
  return {
    id: crypto.randomUUID(),
    type: "step",
    sourcePosition: "right",
    targetPosition: "left",
    position,
    data,
  };
}
export function pipeline(name, steps) {
  const nodes = steps.map(([kind, settings], i) =>
    step(kind, { x: 60 + i * 268, y: 170 }, settings),
  );
  return {
    name,
    nodes,
    edges: nodes.slice(1).map((node, i) => ({
      id: crypto.randomUUID(),
      source: nodes[i].id,
      target: node.id,
    })),
  };
}
export function serializePipeline({ name, nodes, edges }) {
  return {
    name,
    nodes: nodes.map(({ id, position, data }) => ({
      ...step(data.kind, position, data),
      id,
    })),
    edges: edges.map(({ id, source, target }) => ({ id, source, target })),
  };
}
export function restorePipeline(def) {
  if (def.nodes) return serializePipeline(def);
  const {
    name,
    source,
    field,
    contains,
    unique,
    mode,
    join,
    script,
    destination,
  } = def;
  const steps = [
    [
      source === "file"
        ? "file"
        : source === "sample"
          ? "connector"
          : source?.includes("-")
            ? "snapshot"
            : "table",
      { source },
    ],
  ];
  if (destination !== "raw") {
    if (field || unique || mode === "Visual")
      steps.push(["Visual", { field, contains, unique }]);
    if (mode !== "Visual") steps.push([mode, { join, script }]);
  }
  return pipeline(name, [...steps, [destination]]);
}

export const draftKinds = [
  "ml_model",
  "geo",
  "llm",
  "output_table",
  "alert",
  "export",
];
export const isPython = (kind) => kind === "Python" || kind === "pythonInput";
export const multiInput = ["join", "union", "SQL", "Python", "pythonInput"];
export function inputName(index) {
  return index === 0
    ? "source"
    : index === 1
      ? "second"
      : "input_" + (index + 1);
}
export function inputLimits(data) {
  const k = data.kind;
  if (isPython(k)) return [0, Infinity];
  if (k === "api") return [0, 1];
  if (stage(k) === "source") return [0, 0];
  if (k === "join") return [data.right_table ? 1 : 2, 2];
  if (k === "union") return [2, Infinity];
  return [1, k === "SQL" ? Infinity : 1];
}
export function canLink(graph, link) {
  return !linkError(graph, link);
}
function rawSource(node, edges) {
  return (
    stage(node.data.kind) === "source" ||
    (isPython(node.data.kind) && !edges.some((e) => e.target === node.id))
  );
}
export function linkError({ nodes, edges }, { source, target }) {
  const a = nodes.find((n) => n.id === source),
    b = nodes.find((n) => n.id === target);
  if (!a || !b) return "Choose two steps.";
  if (source === target) return "A step cannot connect to itself.";
  if (stage(a.data.kind) === "destination")
    return "Load steps cannot send data.";
  const [, max] = inputLimits(b.data);
  if (!max) return "This source has no input.";
  if (b.data.kind === "raw" && !rawSource(a, edges))
    return "Connect raw snapshots directly to an extract step.";
  if (
    isPython(b.data.kind) &&
    edges.some(
      (e) =>
        e.source === target &&
        nodes.find((n) => n.id === e.target)?.data.kind === "raw",
    )
  )
    return "Replace the raw output with a warehouse before transforming data.";
  const inputs = edges.filter((e) => e.target === target);
  if (inputs.some((e) => e.source === source))
    return "These steps are already connected.";
  if (inputs.length >= max)
    return "All inputs are connected. Drag the existing endpoint to replace one.";
  const seen = new Set(),
    queue = [target];
  while (queue.length) {
    const id = queue.pop();
    if (id === source) return "This connection would create a loop.";
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...edges.filter((e) => e.source === id).map((e) => e.target));
  }
  return "";
}
export function plan(graph, stop) {
  const { nodes, edges } = graph;
  const byId = new Map(nodes.map((n) => [n.id, n])),
    visited = new Set(),
    active = new Set(),
    order = [];
  function visit(id) {
    if (visited.has(id)) return;
    if (active.has(id)) throw Error("Remove the loop in the pipeline.");
    active.add(id);
    const n = byId.get(id);
    if (!n) throw Error("Reconnect the missing step.");
    const { kind, source } = n.data;
    if (draftKinds.includes(kind))
      throw Error(
        kind + " is a design-only step. Remove it or preview an earlier step.",
      );
    const incoming = edges.filter((e) => e.target === id).map((e) => e.source);
    if (new Set(incoming).size !== incoming.length)
      throw Error("Remove duplicate connections.");
    if (kind === "api" && incoming.length) {
      if (source !== "api" || incoming.length !== 1)
        throw Error("Configure the API and connect only one input.");
      visit(incoming[0]);
      if (stage(byId.get(incoming[0]).data.kind) === "destination")
        throw Error("Outputs cannot feed API steps.");
    } else if (stage(kind) === "source") {
      if (!source || incoming.length)
        throw Error("Choose a source for each input.");
    } else {
      const [min, max] = inputLimits(n.data);
      if (incoming.length < min)
        throw Error(
          "Connect " +
            (min === 2 ? "a second input" : "the input") +
            " for " +
            kind +
            ".",
        );
      if (incoming.length > max)
        throw Error("Too many inputs for " + kind + ".");
      for (const parent of incoming) {
        visit(parent);
        if (stage(byId.get(parent).data.kind) === "destination")
          throw Error("Outputs cannot feed other steps.");
        if (kind === "raw" && !rawSource(byId.get(parent), edges))
          throw Error("Connect raw snapshots directly to a source.");
      }
    }
    order.push({ ...n, incoming });
    visited.add(id);
    active.delete(id);
  }
  if (stop) visit(stop);
  else {
    nodes
      .filter((n) => stage(n.data.kind) === "destination")
      .forEach((n) => visit(n.id));
    if (!nodes.length || visited.size !== nodes.length)
      throw Error(
        "Connect all steps to an output, or preview a selected step.",
      );
  }
  return order;
}
export function orderedSteps(graph) {
  return plan(graph).map((n) => n.data);
}
export function legacyPipeline(old) {
  if (!Array.isArray(old.nodes)) throw Error("Invalid local pipeline.");
  const steps = old.nodes.map(({ type, config = {} }) => {
    if (type === "source") {
      const key = String(config.table || "").replace(/^raw_/, "");
      return [
        "table",
        {
          source:
            key === "people"
              ? "persons"
              : [
                    "enterprises",
                    "products",
                    "tasks",
                    "transactions",
                    "addresses",
                  ].includes(key)
                ? key
                : "",
          legacyTable: config.table,
          filter: config.filter,
          limit: config.limit,
        },
      ];
    }
    if (type === "connector")
      return [
        "connector",
        {
          caption: config.connector || "Reconnect",
          connector: config.connector,
        },
      ];
    if (
      !["filter", "rename", "aggregate", "join", ...draftKinds].includes(type)
    )
      throw Error("Unrecognized local step: " + type);
    return [type, { ...config }];
  });
  const graph = pipeline(old.name, steps);
  graph.edges = graph.edges.filter((edge) => {
    const a = graph.nodes.find((n) => n.id === edge.source),
      b = graph.nodes.find((n) => n.id === edge.target);
    return (
      stage(a.data.kind) !== "destination" && stage(b.data.kind) !== "source"
    );
  });
  return graph;
}
