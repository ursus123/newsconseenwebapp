import fs from "node:fs";
const read = (path) => fs.readFileSync(path, "utf8");
const app = read("src/App.jsx"),
  config = read("src/pages.config.js");
const entries = new Map(
  [...config.matchAll(/^\s*"([\w-]+)":\s*(\w+)/gm)].map((m) => [m[1], m[2]]),
);
for (const [, route, component] of app.matchAll(
  /<Route path="\/([\w-]+)" element=\{(?:<LayoutWrapper[^>]*>|<>|)<(\w+)/g,
))
  entries.set(route, component);
entries.set("app", config.match(/^\s*mainPage:\s*"(\w+)"/m)[1]);
entries.set("", "Landing");
entries.set("*", "PageNotFound");
for (const [, path] of app.matchAll(/<Route\s+path="([^"]+)"/g)) {
  if (path !== "/*" && !entries.has(path.replace(/^\//,"")))
    throw Error("Unclassified route " + path);
}
const publicRoutes = new Set([
  "", "*",
  "login",
  "AcceptInvite",
  "ResetPassword",
  "query",
  "explore",
  "pricing",
  "landing",
  "onboarding",
]);
const groups = [
  ["app CompanyGraphHome EntityGraph Relationships ObjectExplorer ObjectViews network", "Graph", "Entity ID, edge and view", "Restore filters and zoom. Recheck visible neighbors"],
  ["People Enterprises Animals Addresses Products Services Plots Territories", "Records", "Record type and authorized ID", "Restore search and selection. Recheck deleted records"],
  ["AddClient ClientOnboarding", "Records", "Enrollment step and client type", "Session draft only. Never restore attachments"],
  ["OperationalUnits", "Access", "Unit and membership role", "Restore unit selection. Recheck membership before editing"],
  ["TaxonomyAdmin DataModels", "Ontology", "Type, mapping and schema revision", "Restore search and expansion. Discard merge approvals"],
  ["Applications Channels Desktop Mobile Dashboard", "Workspace", "Active application and view", "Restore permitted view. Rebuild shortcuts after role changes"],
  ["DesktopSettings Settings", "Workspace", "Preference section", "Restore section. Exclude credentials"],
  ["Permissions TenantAdmin UserManagement InviteUser", "Access", "Policy section and role", "Refresh grants. Drop tokens, pending changes and confirmations"],
  ["Billing", "Finance", "Plan section", "Refresh status. Exclude payment details and checkout state"],
  ["Attendance AttendanceRegister ClockInOut StaffSchedule Schedules", "Operations", "Date, unit and schedule view", "Restore date and view. Never repeat punches or publish shifts"],
  ["Tasks Workflows KineticLayer", "Operations", "Task or workflow ID and stage", "Restore view. Never replay automation"],
  ["ExpenseClaim FieldVisitReport IncidentReport InspectionChecklist LeaveRequest MaintenanceRequest MedAdmin Observations VisitorLog", "Operations", "Form type and step only", "Session draft only. Exclude sensitive values from chat"],
  ["GoodsReceived PurchaseOrder StockCounter Transactions", "Operations", "Transaction type and status", "Restore filters. Reconfirm inventory or payment changes"],
  ["BarcodeScanner", "Operations", "Scanner mode", "Release camera. Exclude scan history"],
  ["DocumentExpiry Documents files", "Documents", "Folder and document ID", "Recheck read access. Drop file buffers and signed URLs"],
  ["PdfToExcel PdfToOntology IngestionAgent", "Data", "Import stage and target type", "Restore mapping options. Reattach files and reapprove loads"],
  ["ETL", "Data", "Pipeline version, snapshot UUID and lineage", "Restore graph without executing. Verify root and batch IDs"],
  ["QueryBuilder", "Data", "Tab and saved snapshot version", "Restore scoped tabs. Exclude SQL, outputs and credentials from chat"],
  ["Reports MarketIntelligence MarketIntelligencePDF", "Analytics", "Report version, filters and source", "Reauthorize report. Regenerate exports on demand"],
  ["MLModels agents", "Intelligence", "Model or agent ID and run status", "Restore selection. Exclude kernels and never rerun jobs"],
  ["DataReadiness", "Data", "Check category and result date", "Refresh findings before suggesting repairs"],
  ["Connectors", "Data", "Provider and connection status", "Restore provider. Discard authentication flow"],
  ["MapExplorer", "Graph", "Layer and permitted area", "Restore viewport. Exclude precise device location"],
  ["IntelligenceInbox Signals alerts", "Intelligence", "Item ID, severity and evidence", "Restore filters and reading position. Recheck visibility"],
  ["copilot idjwi", "Intelligence", "Conversation and pinned page", "Session only. Clear context on account change"],
];
const matrix = new Map();
for (const [routes,...rule] of groups) for (const key of routes.split(" ")) {
  if (!entries.has(key) || matrix.has(key)) throw Error("Invalid disposition " + key);
  matrix.set(key,rule);
}
const guides = {};
const delegated = {
  MapExplorer: "src/components/map/MapView.jsx",
  NetworkPage: "src/components/network/NetworkDashboard.jsx",
  AlertsPageWrapper: "src/pages/AlertsPage.jsx",
};
const exceptions = {
  AttendanceRegister: "Redirect to Attendance",
  ClientOnboarding: "Redirect to AddClient",
  Billing: "Fresh billing status, no checkout recovery",
  Permissions: "Fresh access rules, discard pending edits",
  DataReadiness: "Refresh checks, discard repair state",
  InviteUser: "Fresh invitation, discard recipient and grants",
  Idjwi: "Shared session conversation",
};
const lines = [
  "# Route and workspace inventory",
  "",
  "Generated with `node scripts/audit-workspace.mjs`. This static scan identifies page entry points and opt-in hooks. It does not certify runtime access, mobile behavior or recovery. Public routes and redirects are excluded from personal history by design. Check nested components separately.",
  "",
  "The first 4 columns describe source observations. The remaining columns define ownership and acceptance requirements. Context is an upper limit subject to permissions. See [audit procedures](PLATFORM_AUDIT.md). The root and fallback are included in addition to named routes.",
  "",
  "| Route | Component | Workspace coverage | Direct storage calls | Owner area | Allowed Idjwi context | Recovery requirement |",
  "|---|---|---|---|---|---|---|",
];
for (const [route, name] of [...entries].sort()) {
  const path = "src/pages/" + name + ".jsx";
  const source = fs.existsSync(path) ? read(path) : "";
  const combined = source + (delegated[name] ? read(delegated[name]) : "");
  const adapters = [...combined.matchAll(/useWorkspaceState\(\s*"([^"]+)"/g)].map(
    (m) => m[1].split(".").at(-1),
  );
  const coverage =
    publicRoutes.has(route) || name === "Navigate"
      ? "Outside workspace"
      : name === "ETL"
        ? "Draft, viewport, evidence and personal activity"
        : (adapters.join(", ") || exceptions[name] || "Shell only") +
          (source.includes("usePageContext(") ? " + context" : "");
  const rule = coverage === "Outside workspace"
    ? ["Routing","None",name === "Navigate" ? "Redirect to ETL" : "Exclude from history and drafts"]
    : matrix.get(route);
  if (!rule || (!source && !["Navigate","PageNotFound"].includes(name)))
    throw Error("Missing page or disposition " + route);
  if (coverage !== "Outside workspace" && !coverage.startsWith("Redirect"))
    guides[route] = "I can help with " + rule[1].toLowerCase() + ". Select a visible item or describe the step you need help with.";
  lines.push(
    "| /" +
      route +
      " | " +
      (source ? "["+name+"](../"+path+")" : name) +
      " | " +
      coverage +
      " | " +
      (combined
        ? [...combined.matchAll(/(?:localStorage|sessionStorage)\./g)].length
        : "Review alias") +
      " | " + rule.join(" | ") + " |",
  );
}
const output = "docs/WORKSPACE_ROUTE_INVENTORY.md";
const content = lines.join("\n") + "\n";
if (process.argv.includes("--check")) {
  if (read(output).replaceAll("\r\n","\n") !== content) throw Error("Stale inventory");
} else fs.writeFileSync(output, content);
console.log(entries.size + " route entries");
const modulePath = "src/workspace/routeGuides.js";
const code = "// Generated by scripts/audit-workspace.mjs\nexport const routeGuides = " + JSON.stringify(guides,null,2) + ";\n";
if (process.argv.includes("--check")) {
  if (read(modulePath).replaceAll("\r\n","\n") !== code) throw Error("Stale workspace routes");
} else fs.writeFileSync(modulePath, code);
