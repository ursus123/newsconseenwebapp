export const stage = (kind) =>
  [
    "api",
    "web",
    "database",
    "warehouseInput",
    "pythonInput",
    "connector",
    "table",
    "file",
    "snapshot",
  ].includes(kind)
    ? "source"
    : [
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
        ? 'output = pd.DataFrame([{"example": 1}])'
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
export const multiInput = ["join", "union", "SQL", "Python"];
export function canLink({ nodes, edges }, { source, target }) {
  const a = nodes.find((n) => n.id === source),
    b = nodes.find((n) => n.id === target);
  if (
    !a ||
    !b ||
    stage(a.data.kind) === "destination" ||
    (stage(b.data.kind) === "source" && b.data.kind !== "api")
  )
    return false;
  const inputs = edges.filter((e) => e.target === target);
  if (
    inputs.some((e) => e.source === source) ||
    inputs.length >= (multiInput.includes(b.data.kind) ? 2 : 1)
  )
    return false;
  const seen = new Set(),
    queue = [target];
  while (queue.length) {
    const id = queue.pop();
    if (id === source) return false;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...edges.filter((e) => e.source === id).map((e) => e.target));
  }
  return true;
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
      if (
        !incoming.length ||
        incoming.length > (multiInput.includes(kind) ? 2 : 1)
      )
        throw Error("Connect the input for " + kind + ".");
      if (
        (kind === "union" || (kind === "join" && !n.data.right_table)) &&
        incoming.length !== 2
      )
        throw Error("Connect a second input for " + kind + ".");
      for (const parent of incoming) {
        visit(parent);
        if (stage(byId.get(parent).data.kind) === "destination")
          throw Error("Outputs cannot feed other steps.");
        if (kind === "raw" && stage(byId.get(parent).data.kind) !== "source")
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
