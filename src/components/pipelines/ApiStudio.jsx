import { useWorkspace } from "@/workspace/WorkspaceCore";
import { reparse, saveOriginal } from "@/services/apiFiles";
import React, { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Braces,
  ChevronRight,
  ChevronDown,
  Globe,
  Maximize2,
  Minimize2,
  Play,
  X,
  Trash2,
  Check,
  Search,
  Save,
} from "lucide-react";
import { NotebookStore } from "@/components/querybuilder/NotebookStore";
import ApiCredentials, { credentialOrigin } from "./ApiCredentials";
import PaginationSettings from "./PaginationSettings";
import { MAX_ROWS } from "@/services/etlLimits";
import ChainInput from "./ChainInput";
import { requestSeries, mapSeries } from "@/services/apiChain";
import DataPreview from "./DataPreview";
import { validateRows } from "@/services/etl";
import {
  executeRequest,
  connectionList,
  privateSettings,
} from "@/services/apiExtraction";
import { readApi } from "@/services/apiSources";
import {
  inspect,
  project,
  defaultPath,
  displayPath,
  childPath,
  simplifyNames,
} from "@/services/apiMapping";
import "./ApiStudio.css";

const draftKey = (company) => {
  if (!NotebookStore.scope) throw Error("Sign in to save a draft.");
  return NotebookStore.scope + "/api-drafts/" + company;
};
export function drafts(company) {
  try {
    return JSON.parse(localStorage.getItem(draftKey(company)) || "[]");
  } catch {
    return [];
  }
}
function pairs(values, label) {
  const entries = values
    .filter(([key, value]) => key.trim() || value)
    .map(([k, v]) => [k.trim(), v]);
  if (
    entries.some(([key]) => !key) ||
    new Set(entries.map(([k]) => (label === "Header" ? k.toLowerCase() : k)))
      .size !== entries.length
  )
    throw Error(label + " names must be unique and non-empty.");
  return Object.fromEntries(entries);
}
function initial(data) {
  const notebook = NotebookStore.get(data.notebookId);
  const cell = notebook?.cells.find((c) => c.id === data.cellId);
  const config = cell ? JSON.parse(cell.source) : {};
  const url = config.url ? new URL(config.url) : null;
  if (url && privateSettings(config))
    return {
      protected: true,
      name: data.caption,
      method: "GET",
      url: url.origin,
      headers: [],
      params: [],
      body: "{}",
      execution: "browser",
    };
  const params = Object.entries(config.params || {});
  if (
    url &&
    !config.url.includes("{{") &&
    new Set(url.searchParams.keys()).size ===
      Array.from(url.searchParams).length
  ) {
    for (const [k, v] of url.searchParams)
      if (!params.some(([key]) => key === k)) params.push([k, v]);
    url.search = "";
  }
  return {
    name: data.caption || "",
    responseFormat: config.responseFormat || (cell ? "json" : "auto"),
    fileOptions: config.fileOptions || {},
    credentialId: config.credentialId,
    pagination: config.pagination,
    method: (config.method || "GET").toUpperCase(),
    execution:
      !cell ||
      (config.execution === "server" &&
        (config.publicRequest || !Object.keys(config.headers || {}).length))
        ? "server"
        : "browser",
    url: config.url?.includes("{{") ? config.url : url?.href || "",
    params,
    headers: Object.entries(config.headers || {}),
    body: JSON.stringify(config.body ?? {}, null, 2),
  };
}
function PairList({ label, values, change }) {
  return (
    <div className="as-pairs">
      {values.map((row, i) => (
        <div key={i}>
          {row.map((v, j) => (
            <input
              key={j}
              aria-label={label + " " + (j ? "value " : "name ") + (i + 1)}
              value={v}
              placeholder={j ? "Value" : "Name"}
              onChange={(e) =>
                change(
                  values.map((item, index) =>
                    index === i
                      ? item.map((s, k) => (k === j ? e.target.value : s))
                      : item,
                  ),
                )
              }
            />
          ))}
          <button
            title={"Remove " + label}
            onClick={() => change(values.filter((_, k) => k !== i))}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <button onClick={() => change([...values, ["", ""]])}>
        + Add {label.toLowerCase()}
      </button>
    </div>
  );
}
function Tree({ value, path = [], name = "Response", pick, active }) {
  const [open, toggle] = useState(path.length < 2);
  const [count, more] = useState(30);
  const array = Array.isArray(value);
  const branch = value !== null && typeof value === "object";
  const keys = branch ? Object.keys(value) : [];
  const selected = displayPath(path) === active;
  return (
    <div className="as-branch">
      <div className="as-line" data-selected={selected}>
        {branch ? (
          <button
            aria-expanded={open}
            aria-label={"Toggle " + name}
            onClick={() => toggle(!open)}
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <i />
        )}
        <b>{name}</b>
        {branch ? (
          <>
            <small>
              {array ? "[" + keys.length + "]" : "{" + keys.length + "}"}
            </small>
            <button
              aria-label={"Select " + displayPath(path)}
              onClick={() => pick(path)}
            >
              {selected ? <Check size={12} /> : null}
              {array ? "Use rows" : "Use object"}
            </button>
            {path.some((p) => typeof p === "number") && (
              <button
                title="Include matching children across all parent records"
                onClick={() =>
                  pick(path.map((p) => (typeof p === "number" ? null : p)))
                }
              >
                All parents
              </button>
            )}
          </>
        ) : (
          <code>{JSON.stringify(value).slice(0, 200)}</code>
        )}
      </div>
      {branch && open && (
        <div className="as-child">
          {keys.slice(0, count).map((k) => (
            <Tree
              key={k}
              value={value[k]}
              name={k}
              path={[...path, array ? Number(k) : k]}
              pick={pick}
              active={active}
            />
          ))}
          {keys.length > count && (
            <button onClick={() => more(count + 50)}>Show more</button>
          )}
        </div>
      )}
    </div>
  );
}
const id = (p) => JSON.stringify(p);
const views = ["Table", "JSON explorer", "Schema", "Raw JSON", "Diagnostics"];
export default function ApiStudio({
  data = {},
  company,
  existing,
  upstream,
  draft,
  close,
  apply,
}) {
  const workspace = useWorkspace();
  const modal = useRef(null);
  const [full, expand] = useState(false);
  const [tab, view] = useState(existing ? "Table" : "JSON explorer");
  const [requestTab, section] = useState(draft?.requestTab || "Parameters");
  const [form, setForm] = useState(() => draft?.form || initial(data));
  const [sample, setSample] = useState(upstream?.rows);
  const [mode, setMode] = useState(
    draft?.inputMode || data.inputMode || "first",
  );
  const [index, setIndex] = useState(0);
  const [options, setOptions] = useState(form.fileOptions || {});
  const [original] = useState(() => JSON.stringify(form));
  const [draftId] = useState(() => draft?.id || crypto.randomUUID());
  const [result, setResult] = useState(existing);
  const activeTest = useRef(null);
  const [editingCredential, setEditingCredential] = useState(false);
  const [managing, setManaging] = useState(false);
  const [progress, setProgress] = useState(null);
  const [busy, loading] = useState(false);
  const [error, fail] = useState("");
  const [note, notify] = useState("");
  const [query, search] = useState("");
  const [path, setPath] = useState(
    draft?.path ||
      data.apiMapping?.path ||
      existing?.recordsPath ||
      defaultPath(existing?.data),
  );
  const [selection, select] = useState(
    draft?.selection || data.apiMapping?.columns || null,
  );
  const [collapsed, collapse] = useState(Boolean(existing));
  const current = connectionList(NotebookStore.getAll()).find(
    (c) => data.notebookId === c.notebookId && data.cellId === c.cellId,
  );
  const editable = !data.source || (current?.allowed && !form.protected);
  const [hideFields, hide] = useState(false);
  const execution = form.execution || "server";
  const [raw, showRaw] = useState(false);
  const part = result?.responses?.[index] || result;
  const file = part?.file;
  const fileIssue = (result?.responses || [result]).find(
    (r) => r?.fileError,
  )?.fileError;
  const pending =
    file && JSON.stringify(form.fileOptions || {}) !== JSON.stringify(options);
  const payload = part?.data;
  const info = part?.diagnostics;
  const schema = useMemo(() => {
    if (!payload) return { fields: [], count: 0 };
    const schema = inspect(payload, path);
    if (file)
      for (const field of schema.fields) {
        if (field.path.length === 1) field.name = String(field.path[0]);
      }
    return schema;
  }, [payload, path, file]);
  const columns =
    selection || schema.fields.map(({ path, name }) => ({ path, name }));
  const mapping = { path, columns };
  const fieldMap = new Map(columns.map((c) => [id(c.path), c]));
  const filtered = schema.fields.filter((c) =>
    c.name.toLowerCase().includes(query.toLowerCase()),
  );
  let problem = "",
    rows = [];
  if (payload)
    try {
      rows = project(payload, mapping, 100);
    } catch (err) {
      problem = err.message;
    }
  useEffect(() => {
    const dialog = modal.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function edit(changes) {
    if (
      Object.hasOwn(changes, "url") &&
      form.credentialId &&
      credentialOrigin(changes.url) !== credentialOrigin(form.url)
    ) {
      changes.credentialId = undefined;
    }
    if (changes.credentialId) changes.execution = "server";
    if (Object.hasOwn(changes, "url") || Object.hasOwn(changes, "method")) {
      select(null);
      search("");
      setPath([]);
      hide(false);
    }
    if (changes.method === "POST") setMode("first");
    if (
      changes.method === "POST" ||
      (changes.responseFormat &&
        !["json", "auto"].includes(changes.responseFormat))
    ) {
      changes.pagination = undefined;
      if (requestTab === "Pagination") section("Parameters");
    }
    if (
      Object.hasOwn(changes, "pagination") &&
      changes.pagination?.rowsPath !== form.pagination?.rowsPath
    ) {
      select(null);
      setPath([]);
      search("");
    }
    if (Object.hasOwn(changes, "url") || changes.responseFormat) {
      changes.fileOptions = {};
      setOptions({});
      select(null);
      setPath([]);
    }
    setForm({ ...form, ...changes });
    setResult(null);
    notify(
      form.credentialId &&
        Object.hasOwn(changes, "url") &&
        Object.hasOwn(changes, "credentialId")
        ? "Provider changed. Select a credential for this host if required."
        : "",
    );
    fail("");
    showRaw(false);
  }
  function config() {
    if (!form.name.trim()) throw Error("Enter a connection name.");
    const url = new URL(form.url.trim());
    if (
      privateSettings({
        url: form.url.includes("{{") ? form.url.trim() : url.href,
        params: pairs(form.params, "Parameter"),
        body: form.method === "POST" ? JSON.parse(form.body) : undefined,
        headers: pairs(form.headers, "Header"),
        publicRequest: true,
      })
    )
      throw Error(
        "Remove private fields and URL fragments. Use Authentication for credentials.",
      );
    if (url.protocol !== "https:" || url.password || url.username)
      throw Error("Enter a public HTTPS endpoint without credentials.");
    const headers = pairs(form.headers, "Header");
    if (
      Object.keys(headers).some(
        (k) =>
          !/^(accept|accept-language|x-[a-z0-9-]+)$/i.test(k) ||
          /token|auth|key|secret|cookie/i.test(k),
      )
    )
      throw Error(
        "Use only public Accept, Accept-Language or X- headers. Never enter credentials.",
      );
    return {
      url: form.url.includes("{{") ? form.url.trim() : url.href,
      method: form.method,
      responseFormat: form.responseFormat || "json",
      fileOptions: form.fileOptions || {},
      credentialId: form.credentialId || undefined,
      pagination: form.pagination?.mode ? form.pagination : undefined,
      params: pairs(form.params, "Parameter"),
      headers,
      execution,
      publicRequest: true,
      ...(form.method === "POST" ? { body: JSON.parse(form.body) } : {}),
    };
  }
  function insert(token, target, key) {
    if (target === "URL path") {
      const [base, ...rest] = form.url.split("?");
      if (!base.startsWith("https://") || !base.slice(8).split("/")[0])
        throw Error("Enter the fixed HTTPS endpoint first.");
      edit({ url: [base.replace(/\/$/, "") + "/" + token, ...rest].join("?") });
    } else if (target === "Query parameter") {
      section("Parameters");
      const idx = form.params.findIndex(([name]) => name === key);
      edit({
        params:
          idx < 0
            ? [...form.params, [key, token]]
            : form.params.map((p, i) => (i === idx ? [key, token] : p)),
      });
    } else {
      const body = JSON.parse(form.body);
      if (!body || Array.isArray(body) || typeof body !== "object")
        throw Error("Use a JSON object for the property picker.");
      section("Body");
      edit({ body: JSON.stringify({ ...body, [key]: token }, null, 2) });
    }
  }
  async function applyOptions() {
    loading(true);
    fail("");
    try {
      const next = await reparse(result, options);
      setResult(next);
      setForm({ ...form, fileOptions: options });
      if (
        ["header", "sheet", "encoding", "delimiter"].some(
          (k) => form.fileOptions?.[k] !== options[k],
        )
      )
        select(null);
      setPath([]);
      showRaw(false);
      search("");
      if (!(next.responses || [next]).some((r) => r.fileError)) view("Table");
    } catch (e) {
      fail(e.message);
    } finally {
      loading(false);
    }
  }
  async function test() {
    activeTest.current = new AbortController();
    setProgress(null);
    loading(true);
    fail("");
    notify("");
    setResult(null);
    const start = performance.now();
    try {
      let next;
      const request = editable ? config() : null;
      const input = upstream ? sample || (await upstream.load()) : undefined;
      setSample(input);
      setIndex(0);
      if (editable) {
        const confirm = (msg) => window.confirm(msg);
        next = await requestSeries(
          request,
          input,
          upstream ? mode : null,
          confirm,
          (resolved, approve, budget) =>
            executeRequest(
              resolved,
              execution === "server",
              (msg) =>
                input || form.method === "POST"
                  ? approve(msg)
                  : execution === "server" && current && !current.server
                    ? window.confirm(
                        "Send this public URL and its visible settings to the Newsconseen server? Check for secrets first.",
                      )
                    : true,
              undefined,
              form.name,
              {
                budget,
                signal: activeTest.current.signal,
                onProgress: setProgress,
              },
            ),
          new URL(request.url).origin + " via " + execution,
        );
      } else
        await readApi(
          { ...data, apiMapping: null },
          (r) => {
            next = r;
          },
          input,
        );
      setResult(next);
      if (!selection) setPath(next.recordsPath || defaultPath(next.data));
      search("");
      view(
        next.file
          ? (next.responses || [next]).some((r) => r.fileError)
            ? "Import settings"
            : "Table"
          : "JSON explorer",
      );
    } catch (err) {
      fail(err.message);
      view("Diagnostics");
      setResult({
        diagnostics: err.diagnostics || {
          elapsed: Math.round(performance.now() - start),
        },
      });
    } finally {
      loading(false);
      setProgress(null);
      activeTest.current = null;
    }
  }
  // Auto-recovery is restricted to public GET forms without request secrets.
  React.useEffect(() => {
    if (
      !workspace?.prefs.restore ||
      !editable ||
      !form.name.trim() ||
      form.method !== "GET" ||
      form.credentialId ||
      form.headers?.length ||
      form.params?.length ||
      (form.body?.trim() && form.body.trim() !== "{}") ||
      (JSON.stringify(form) === original && !selection)
    )
      return;
    try {
      const url = new URL(form.url);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        privateSettings({ url: form.url, publicRequest: true })
      )
        return;
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      try {
        const list = drafts(company).filter((d) => d.id !== draftId);
        const { name, url, method, execution, responseFormat } = form;
        const safe = {
          name,
          url,
          method,
          execution,
          responseFormat,
          fileOptions: options,
          params: [],
          headers: [],
          body: "{}",
        };
        localStorage.setItem(
          draftKey(company),
          JSON.stringify([
            {
              id: draftId,
              form: safe,
              inputMode: mode,
              path,
              selection,
              requestTab,
            },
            ...list,
          ]),
        );
        notify("Public GET draft saved on this device.");
      } catch {
        notify("Draft recovery unavailable on this device.");
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [
    workspace?.prefs.restore,
    editable,
    form,
    mode,
    options,
    path,
    selection,
    requestTab,
    company,
    draftId,
    original,
  ]);
  function saveDraft() {
    try {
      if (!form.name.trim()) throw Error("Name this draft first.");
      if (
        privateSettings({
          url: form.url.trim() || "https://example.org",
          body: form.body?.trim() ? JSON.parse(form.body) : undefined,
          params: pairs(form.params, "Parameter"),
          headers: pairs(form.headers, "Header"),
          publicRequest: true,
        })
      )
        throw Error(
          "Remove private fields before saving. Use Authentication for credentials.",
        );
      const list = drafts(company).filter((d) => d.id !== draftId);
      localStorage.setItem(
        draftKey(company),
        JSON.stringify([
          { id: draftId, form, inputMode: mode, path, selection, requestTab },
          ...list,
        ]),
      );
      fail("");
      notify("Draft saved on this device.");
    } catch (e) {
      fail(e.message);
    }
  }
  function commit() {
    try {
      const output = validateRows(mapSeries(result, mapping));
      let update = { apiMapping: mapping, inputMode: upstream ? mode : null };
      if (editable && (!current || JSON.stringify(form) !== original)) {
        const key = "api_" + crypto.randomUUID().replaceAll("-", "");
        const cell = {
          id: crypto.randomUUID(),
          type: "api_config",
          status: "idle",
          output: null,
          source: JSON.stringify(config(), null, 2),
        };
        const name = form.name.trim();
        NotebookStore.set(key, {
          id: key,
          name,
          type: "api",
          connected: true,
          updatedAt: new Date().toISOString(),
          cells: [cell],
          outputSchema: [],
        });
        update = {
          ...update,
          source: "api",
          apiTable: "",
          notebookId: key,
          cellId: cell.id,
          params: {},
          caption: name,
          providerName: name,
          sourceLabel: new URL(form.url).hostname,
        };
      }
      if (editable)
        localStorage.setItem(
          draftKey(company),
          JSON.stringify(drafts(company).filter((d) => d.id !== draftId)),
        );
      apply(update, result, output);
      close();
    } catch (e) {
      fail(e.message);
    }
  }
  function pick(p) {
    setPath(p);
    showRaw(false);
    hide(false);
    select(null);
    search("");
    view("Table");
  }
  function changeColumn(field, name) {
    const key = id(field.path);
    if (name === null) select(columns.filter((c) => id(c.path) !== key));
    else if (!fieldMap.has(key))
      select([...columns, { path: field.path, name }]);
    else select(columns.map((c) => (id(c.path) === key ? { ...c, name } : c)));
  }
  return createPortal(
    <dialog
      ref={modal}
      className={"api-studio" + (full ? " as-full" : "")}
      aria-label="API workspace"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !managing) close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <span className="as-mark">
          <Globe size={20} />
        </span>
        <div>
          <small>EXTRACT / API</small>
          <h2>{form.name || "Add custom API"}</h2>
        </div>
        <button
          title={full ? "Restore window" : "Full screen"}
          onClick={() => expand(!full)}
        >
          {full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        <button
          aria-label="Close API workspace"
          disabled={busy || managing}
          onClick={close}
        >
          <X size={19} />
        </button>
      </header>
      <main className={collapsed ? "as-collapsed" : ""}>
        {!collapsed && (
          <fieldset disabled={busy} className="as-request">
            <h3>Request</h3>
            {editable ? (
              <>
                <label>
                  Connection name
                  <input
                    maxLength={100}
                    value={form.name}
                    onChange={(e) => edit({ name: e.target.value })}
                    placeholder="Election results"
                  />
                </label>
                <label>
                  Execution
                  <select
                    className="as-execution"
                    value={execution}
                    disabled={form.method === "POST" || !!form.credentialId}
                    onChange={(e) => edit({ execution: e.target.value })}
                  >
                    <option value="browser">Browser</option>
                    <option value="server">Newsconseen server</option>
                  </select>
                </label>
                {current &&
                  execution !== (current.server ? "server" : "browser") && (
                    <p className="as-explain">
                      Test this mode, then use it in the pipeline to save a new
                      connection. The original stays available.
                    </p>
                  )}
                <label>
                  Endpoint URL
                  <textarea
                    rows={3}
                    disabled={managing || editingCredential}
                    value={form.url}
                    placeholder="https://example.org/results"
                    onChange={(e) => edit({ url: e.target.value })}
                  />
                </label>
                <ApiCredentials
                  key={credentialOrigin(form.url)}
                  origin={credentialOrigin(form.url)}
                  id={form.credentialId}
                  change={(credentialId) => edit({ credentialId })}
                  managing={managing}
                  onManaging={setManaging}
                  onEditing={setEditingCredential}
                />
                <label>
                  Response format
                  <select
                    className="as-execution"
                    value={form.responseFormat || "json"}
                    onChange={(e) => edit({ responseFormat: e.target.value })}
                  >
                    <option value="auto">Auto / JSON, CSV, TSV or Excel</option>
                    <option value="json">JSON</option>
                    <option value="csv">CSV</option>
                    <option value="tsv">TSV</option>
                    <option value="excel">Excel (.xlsx or .xls)</option>
                  </select>
                </label>
                {upstream && (
                  <ChainInput
                    upstream={upstream}
                    rows={sample}
                    setRows={(rows) => {
                      setSample(rows);
                      setResult(null);
                    }}
                    mode={mode}
                    onMode={(value) => {
                      setMode(value);
                      setResult(null);
                    }}
                    onInsert={insert}
                    method={form.method}
                  />
                )}
                <div className="as-actions">
                  <select
                    aria-label="HTTP method"
                    value={form.method}
                    onChange={(e) => {
                      edit({ method: e.target.value });
                      section(
                        e.target.value === "POST" ? "Body" : "Parameters",
                      );
                    }}
                  >
                    <option>GET</option>
                    <option disabled={execution === "browser"}>POST</option>
                  </select>
                  <button
                    className="as-primary"
                    disabled={managing || editingCredential}
                    onClick={test}
                  >
                    <Play size={14} />
                    {busy ? "Testing..." : "Test connection"}
                  </button>
                </div>
                <nav>
                  {[
                    "Parameters",
                    "Headers",
                    ...(form.method === "POST"
                      ? ["Body"]
                      : ["json", "auto"].includes(form.responseFormat || "json")
                        ? ["Pagination"]
                        : []),
                  ].map((t) => (
                    <button
                      key={t}
                      aria-pressed={requestTab === t}
                      onClick={() => section(t)}
                    >
                      {t}
                      {t === "Pagination" && form.pagination?.mode
                        ? " (on)"
                        : ""}
                    </button>
                  ))}
                </nav>
                {requestTab === "Pagination" ? (
                  <PaginationSettings
                    value={form.pagination}
                    change={(pagination) => edit({ pagination })}
                  />
                ) : requestTab === "Body" ? (
                  <label>
                    JSON body
                    <textarea
                      rows={7}
                      value={form.body}
                      onChange={(e) => edit({ body: e.target.value })}
                    />
                  </label>
                ) : requestTab === "Headers" ? (
                  <>
                    <PairList
                      label="Header"
                      values={form.headers}
                      change={(headers) => edit({ headers })}
                    />
                    <p>Accept, Accept-Language and public X- headers only.</p>
                  </>
                ) : (
                  <PairList
                    label="Parameter"
                    values={form.params}
                    change={(params) => edit({ params })}
                  />
                )}
                <p>
                  Keep secrets out of the URL, headers and body.{" "}
                  {execution === "browser"
                    ? "Browser requests require provider permission."
                    : "POST requires the server and confirmation."}{" "}
                  Drafts and connections stay on this device. Editing a saved
                  request creates a new connection.
                </p>
                <button
                  className="as-save"
                  disabled={managing || editingCredential}
                  onClick={saveDraft}
                >
                  <Save size={14} />
                  Save draft
                </button>
              </>
            ) : (
              <>
                {form.protected && (
                  <>
                    <p>
                      Private settings are hidden. Your original request stays
                      on this device.
                    </p>
                    <button
                      onClick={() =>
                        edit({
                          ...form,
                          protected: false,
                          execution: "server",
                          url: "",
                          name: form.name + " (public)",
                        })
                      }
                    >
                      Create public copy
                    </button>
                  </>
                )}
                <p>
                  {current
                    ? "This connection uses local Query Builder settings."
                    : "Edit built-in parameters in the step settings."}
                </p>
                <button
                  className="as-primary"
                  disabled={managing || editingCredential}
                  onClick={test}
                >
                  {busy ? "Testing..." : "Test connection"}
                </button>
              </>
            )}
            {note && <p role="status">{note}</p>}
          </fieldset>
        )}
        <section className="as-response">
          <div className="as-row">
            <button
              disabled={managing || editingCredential}
              onClick={() => collapse(!collapsed)}
            >
              {collapsed ? "Show request" : "Hide request"}
            </button>
            <strong>Response</strong>
            {progress && (
              <>
                <span role="status">
                  Page {progress.page} / {progress.rows.toLocaleString()} rows
                  received
                </span>
                <button onClick={() => activeTest.current?.abort()}>
                  Cancel
                </button>
              </>
            )}
            {info && (
              <span>
                {info.pages != null && info.pages + " pages / "}
                {info.status && "HTTP " + info.status + " / "}
                {info.elapsed} ms{" "}
                {info.bytes != null &&
                  " / " + info.bytes.toLocaleString() + " B"}
              </span>
            )}
          </div>
          <nav>
            {(file
              ? [
                  "Table",
                  "Import settings",
                  "Schema",
                  "Raw JSON",
                  "Diagnostics",
                ]
              : views
            ).map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                disabled={!payload && t !== "Diagnostics"}
                onClick={() => view(t)}
              >
                {file && t === "Raw JSON" ? "Parsed rows" : t}
              </button>
            ))}
          </nav>
          {file && (
            <div className="as-file">
              <strong title={file.name}>{file.name}</strong>
              <span>{(file.blob.size / 1024).toFixed(1)} KB</span>
              <button onClick={() => saveOriginal(file)}>
                Download original
              </button>
            </div>
          )}
          {fileIssue && <div role="alert">{fileIssue}</div>}
          {pending && (
            <div role="status">Apply import settings before continuing.</div>
          )}
          {error && <div role="alert">{error}</div>}
          {result?.responses && (
            <div className="chain-trace">
              <select
                aria-label="Chained response"
                value={index}
                onChange={(e) => setIndex(Number(e.target.value))}
              >
                {result.responses.map((_, i) => (
                  <option key={i} value={i}>
                    Request {i + 1} of {result.responses.length}
                  </option>
                ))}
              </select>
              <code>
                {Object.entries(part.values)
                  .map(([k, v]) => k + " = " + String(v).slice(0, 150))
                  .join(" / ")}
              </code>
            </div>
          )}
          {payload && !file && !(tab === "Table" && raw) && (
            <div className="as-path">
              <code title={displayPath(path)}>{displayPath(path)}</code>
              <span>
                {tab === "Table"
                  ? raw
                    ? "Original data"
                    : schema.count > 100
                      ? "Showing 100 of " + schema.count + " rows"
                      : "Selected path"
                  : schema.count + " records / " + columns.length + " fields"}
              </span>
              <button onClick={() => pick([])}>Root</button>
            </div>
          )}
          <div className="as-scroll">
            {tab === "Import settings" && file ? (
              <fieldset className="as-import" disabled={busy}>
                <h3>Choose data to import</h3>
                <p>
                  Changes apply to all files in this step. Adjust the selection
                  without downloading again.
                </p>
                {file.book ? (
                  <label>
                    Worksheet
                    <select
                      value={options.sheet || ""}
                      onChange={(e) =>
                        setOptions({ ...options, sheet: e.target.value })
                      }
                    >
                      <option value="">
                        First worksheet ({file.sheets[0]})
                      </option>
                      {file.sheets.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label>
                      Delimiter
                      <select
                        value={options.delimiter || ""}
                        onChange={(e) =>
                          setOptions({ ...options, delimiter: e.target.value })
                        }
                      >
                        <option value="">Automatic</option>
                        <option value=",">Comma</option>
                        <option value=";">Semicolon</option>
                        <option value={"\t"}>Tab</option>
                        <option value="|">Pipe</option>
                      </select>
                    </label>
                    <label>
                      Encoding
                      <select
                        value={options.encoding || "utf-8"}
                        onChange={(e) =>
                          setOptions({ ...options, encoding: e.target.value })
                        }
                      >
                        <option value="utf-8">UTF-8</option>
                        <option value="windows-1252">Windows-1252</option>
                      </select>
                    </label>
                  </>
                )}
                <div>
                  {[
                    ["header", "Header row", "1"],
                    ["first", "First data row", "After header"],
                    ["last", "Last data row", "End of file"],
                  ].map(([k, label, placeholder]) => (
                    <label key={k}>
                      {label}
                      <input
                        type="number"
                        min="1"
                        step="1"
                        placeholder={placeholder}
                        value={options[k] || ""}
                        onChange={(e) =>
                          setOptions({ ...options, [k]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                <p>
                  Rows start at 1. Include up to 50,000 data records per run.
                  The last row is included.
                </p>
                <button className="as-primary" onClick={applyOptions}>
                  Apply settings
                </button>
              </fieldset>
            ) : tab === "Diagnostics" ? (
              <dl>
                {Object.entries({
                  Method: info?.method,
                  Host: info?.host,
                  Execution: info?.mode,
                  "Provider HTTP": info?.status,
                  "Service HTTP": info?.serviceStatus,
                  "Elapsed (ms)": info?.elapsed,
                  "Server (ms)": info?.serverTime,
                  "Pages received": info?.pages,
                  "Records received": info?.recordCount,
                  Authentication: info?.authentication,
                  "Response bytes": info?.bytes,
                  Redirects: info?.redirects,
                  "Content-Type": info?.contentType,
                  Filename: file?.name,
                  Worksheet:
                    file?.selected && file?.book ? file.selected : null,
                  "SHA-256": file?.sha256,
                  ETag: info?.etag,
                  "Last-Modified": info?.modified,
                  "Retry-After": info?.retry,
                })
                  .filter(([, v]) => v != null)
                  .map(([k, v]) => (
                    <React.Fragment key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </React.Fragment>
                  ))}
                {!info && (
                  <p>Test the request to inspect its status and timing.</p>
                )}
              </dl>
            ) : !payload ? (
              <div className="as-empty">
                <Braces size={36} />
                <h3>
                  {busy ? "Waiting for a response" : "Explore your response"}
                </h3>
                <p>
                  Test the connection to choose rows, flatten objects and select
                  output columns.
                </p>
              </div>
            ) : tab === "Raw JSON" ? (
              <pre>{JSON.stringify(payload, null, 2)}</pre>
            ) : tab === "JSON explorer" ? (
              <>
                <p>
                  Choose an object for a single record or an array for one row
                  per item.
                </p>
                <Tree value={payload} pick={pick} active={displayPath(path)} />
              </>
            ) : tab === "Schema" ? (
              <table>
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Type</th>
                    <th>Null or missing</th>
                  </tr>
                </thead>
                <tbody>
                  {schema.fields.map((c) => (
                    <tr key={id(c.path)}>
                      <td>{c.name}</td>
                      <td>{c.type}</td>
                      <td>{c.missing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div
                className={"as-table" + (hideFields || raw ? " as-hidden" : "")}
              >
                <div className="as-fieldbar">
                  <div>
                    <button aria-pressed={!raw} onClick={() => showRaw(false)}>
                      Mapped preview
                    </button>
                    <button aria-pressed={raw} onClick={() => showRaw(true)}>
                      Raw response
                    </button>
                  </div>
                  {!raw && (
                    <div>
                      <button
                        disabled={!columns.length}
                        onClick={() => select(simplifyNames(columns))}
                      >
                        Simplify names
                      </button>
                      <button onClick={() => hide(!hideFields)}>
                        {hideFields ? "Show fields" : "Hide fields"}
                      </button>
                    </div>
                  )}
                </div>
                {!hideFields && !raw && (
                  <div className="as-fields">
                    <div className="as-actions">
                      <Search size={15} />
                      <input
                        aria-label="Find fields"
                        placeholder="Find fields"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                      <button onClick={() => select(null)}>All</button>
                      <button onClick={() => select([])}>None</button>
                    </div>
                    {schema.fields.map((c) => {
                      if (!filtered.includes(c)) return null;
                      const chosen = fieldMap.get(id(c.path));
                      return (
                        <div key={id(c.path)}>
                          <label title={c.name}>
                            <input
                              type="checkbox"
                              checked={!!chosen}
                              onChange={(e) =>
                                changeColumn(
                                  c,
                                  e.target.checked ? c.name : null,
                                )
                              }
                            />
                            <span>{c.name}</span>
                          </label>
                          {chosen ? (
                            <input
                              aria-label={"Rename " + c.name}
                              value={chosen.name}
                              onChange={(e) => changeColumn(c, e.target.value)}
                            />
                          ) : (
                            <small>{c.type}</small>
                          )}
                          {c.types.has("array") && (
                            <button
                              onClick={() =>
                                pick(childPath(payload, path, c.path))
                              }
                            >
                              Rows
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {raw ? (
                  <DataPreview
                    key="raw"
                    rows={project(payload, null)
                      .slice(0, 100)
                      .map((v) =>
                        v && typeof v === "object" && !Array.isArray(v)
                          ? v
                          : { value: v },
                      )}
                    title="Raw response"
                  />
                ) : problem ? (
                  <p role="alert">{problem}</p>
                ) : (
                  <DataPreview
                    key={displayPath(path)}
                    rows={rows}
                    order={columns.map((c) => c.name.trim())}
                    title="Mapped preview"
                  />
                )}
              </div>
            )}
          </div>
        </section>
      </main>
      <footer>
        <span>
          {payload
            ? "Preview up to 100 rows. Detect up to 250 fields from the first 1,000 rows. " +
              (schema.count > MAX_ROWS ? "Select up to 50,000 rows." : "")
            : "No response stored in pipeline versions."}
        </span>
        {payload && tab !== "Table" && (
          <button onClick={() => view("Table")}>Convert to table</button>
        )}
        <button
          className="as-primary"
          onClick={commit}
          disabled={
            busy ||
            editingCredential ||
            managing ||
            !!pending ||
            !!fileIssue ||
            !payload ||
            !!problem ||
            schema.count > MAX_ROWS ||
            (tab === "Table" && raw)
          }
        >
          <Check size={15} />
          Use in pipeline
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
