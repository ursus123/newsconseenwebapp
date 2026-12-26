import { draftKinds, inputLimits, stage } from "../../services/etlGraph.js";

export function edgeUnderPointer(event, board) {
  const point = event.changedTouches?.[0] || event;
  const line = document
    .elementsFromPoint(point.clientX, point.clientY)
    .find((el) => board?.contains(el) && el.closest(".react-flow__edge"));
  return line?.closest(".react-flow__edge").getAttribute("data-id");
}

const colors = {
  ready: "#718397",
  running: "#2376d5",
  success: "#078363",
  failed: "#c33939",
  warning: "#c7700a",
};
export function displayEdges(graph, execution, hover) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n.data]));
  const counts = new Map();
  for (const { target } of graph.edges)
    counts.set(target, (counts.get(target) || 0) + 1);
  function incomplete(id) {
    const data = nodes.get(id);
    return (
      !data ||
      draftKinds.includes(data.kind) ||
      (counts.get(id) || 0) < inputLimits(data)[0] ||
      (stage(data.kind) === "source" && !data.source)
    );
  }
  return graph.edges.map((edge) => {
    const { source, target } = edge;
    const from = execution[source],
      to = execution[target];
    const pending = incomplete(source) || incomplete(target);
    const status = [from?.status, to?.status].includes("failed")
      ? "failed"
      : to?.status === "running" || from?.status === "running"
        ? "running"
        : pending
          ? "warning"
          : from?.status || "ready";
    const color = hover === edge.id ? "#008878" : colors[status];
    const label =
      from?.count != null
        ? from.count.toLocaleString() +
          " " +
          (from.count === 1 ? "row" : "rows")
        : undefined;
    return {
      ...edge,
      animated: status === "running",
      label,
      ariaLabel: [status, label].filter(Boolean).join(", "),
      style: {
        stroke: color,
        strokeWidth: hover === edge.id ? 5 : 2,
        strokeDasharray: pending ? "5 5" : undefined,
      },
      markerEnd: { type: "arrowclosed", color },
      labelStyle: { fill: color, fontWeight: 600, fontSize: 12 },
      labelBgPadding: [5, 3],
      labelBgBorderRadius: 5,
    };
  });
}
