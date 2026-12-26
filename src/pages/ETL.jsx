import { snapshotInsert, readSnapshot, readTable } from "@/services/etlBatches";
import { MAX_BYTES, BATCH_ROWS } from "@/services/etlLimits";
import Lineage from "@/components/pipelines/Lineage";
import Automation from "@/components/pipelines/Automation";
import {
  apiEvidence,
  fileEvidence,
  snapshotEvidence,
  savedEvidence,
  traceStep,
  createRun,
} from "@/services/etlProvenance";
import DataPreview from "@/components/pipelines/DataPreview";
import { mapSeries } from "@/services/apiChain";
import ApiStudio from "@/components/pipelines/ApiStudio";
import { parseExtractFile } from "@/services/extractFiles";
import { readApi } from "@/services/apiSources";
import PipelineBuilder from "@/components/pipelines/PipelineBuilder";
import { executePipeline } from "@/services/pipelineExecution";

import {
  serializePipeline,
  legacyPipeline,
  pipeline,
  restorePipeline,
  stage,
} from "@/services/etlGraph";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/api/supabaseEntityClient";
import { NotebookStore } from "@/components/querybuilder/NotebookStore";
import { validateRows } from "@/services/etl";
import { runNotebook } from "@/services/notebookRuntime";
import Connectors from "./Connectors";
import Pipelines from "./Pipelines";
import Ingestion from "./IngestionAgent";
import "./ETL.css";

const sources = {
  tasks: "Tasks · App",
  transactions: "Transactions · App",
  products: "Products",
  persons: "People",
  enterprises: "Enterprises",
  addresses: "Addresses",
};
const destinations = {
  raw: "Raw snapshot",
  warehouse: "Data Warehouse",
  report: "Reports · Published dataset",
  products: "Products · Update descriptions",
};
const initial = pipeline("Untitled pipeline", []);
const tabs = [
  "Builder",
  "Connectors",
  "Ingestion",
  "Data Warehouse",
  "Saved pipelines",
  "Monitoring",
];
const labels = {
  ...destinations,
  pipeline: "Pipeline",
  run: "Product changes",
};

async function checked(query) {
  const { data, error } = await query;
  if (error)
    throw Error(
      error.code === "PGRST205" || error.code === "42P01"
        ? "Warehouse unavailable. Apply migration 020_etl.sql."
        : error.message,
    );
  return data;
}

async function profile() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw Error("Sign in to access ETL.");
  const p = await checked(
    supabase
      .from("user_profiles")
      .select("company_id,role")
      .eq("id", user.id)
      .single(),
  );
  if (!p.company_id || !["admin", "super_admin"].includes(p.role))
    throw Error("A company administrator account is required.");
  return p.company_id;
}

export function PublishedReports({ onBack }) {
  return <Access reports onBack={onBack} />;
}
export default function ETL() {
  return <Access />;
}
function Access({ reports, onBack }) {
  const access = useQuery({
    queryKey: ["etl-access", reports],
    queryFn: profile,
    retry: false,
    gcTime: 0,
  });
  return (
    <div className="etl">
      {reports && <button onClick={onBack}>← Reports</button>}
      {access.error ? (
        <p role="alert">{access.error.message}</p>
      ) : access.data ? (
        <Workspace key={access.data} company={access.data} reports={reports} />
      ) : (
        "Checking access…"
      )}
    </div>
  );
}

function Workspace({ company, reports }) {
  const [tab, setTab] = useState(reports ? "Published datasets" : "Builder");
  const [config, setConfig] = useState(initial);
  const [preview, setPreview] = useState(null);
  const [files, setFiles] = useState({});
  const [samples, setSamples] = useState({});
  const [execution, setExecution] = useState({});
  const [results, setResults] = useState([]);
  const [local, setLocal] = useState([]);
  const [legacyReview, setLegacyReview] = useState(false);
  const [message, setMessage] = useState("");
  const pane = React.useRef(null);
  React.useEffect(() => {
    if (preview || message) pane.current?.scrollIntoView({ block: "nearest" });
  }, [preview, message]);
  const [outputName, setOutputName] = useState("");
  const [session, setSession] = useState(0);
  function resetInputs() {
    setSession((s) => s + 1);
    setFiles({});
    setSamples({});

    setLegacyReview(false);
  }
  function localList() {
    try {
      const parsed = JSON.parse(
        localStorage.getItem("pipelines_" + company) || "[]",
      );
      if (!Array.isArray(parsed)) throw Error();
      setLocal(parsed);
    } catch {
      setMessage(
        "Local pipeline data could not be read. The original data has been preserved.",
      );
    }
  }
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const notebooks = Object.values(NotebookStore.getAll()).filter(
    (n) => n.type === "python",
  );
  const catalog = useQuery({
    queryKey: ["etl-assets", company, reports],
    retry: false,
    queryFn: () =>
      checked(
        supabase
          .from("etl_assets")
          .select(
            "id,name,source,kind,created_at,row_count,total:definition->>totalRows",
          )
          .is("definition->>batchParent", null)
          .eq("company_id", company)
          .in(
            "kind",
            reports
              ? ["report"]
              : ["warehouse", "raw", "report", "pipeline", "run"],
          )
          .order("created_at", { ascending: false })
          .limit(200),
      ),
  });
  const assets = (catalog.data || []).map((a) => ({
    ...a,
    row_count: Number(a.total ?? a.row_count),
  }));
  const datasets = assets.filter((a) =>
    ["raw", "warehouse", "report"].includes(a.kind),
  );
  const library =
    tab === "Saved pipelines"
      ? assets.filter((a) => a.kind === "pipeline")
      : tab === "Monitoring"
        ? assets
        : datasets;
  const asset = async (id) =>
    readSnapshot(
      await checked(
        supabase
          .from("etl_assets")
          .select("*")
          .eq("company_id", company)
          .eq("id", id)
          .single(),
      ),
      (ids) =>
        checked(
          supabase
            .from("etl_assets")
            .select("*")
            .eq("company_id", company)
            .in("id", ids),
        ),
    );
  const update = (patch) => {
    setConfig((old) => ({ ...old, ...patch }));
    setPreview(null);
    setExecution({});
    setResults([]);
    setMessage("");
  };
  function navigate(next) {
    setTab(next);
    setPreview(null);
    setExecution({});
    setResults([]);
    setFilter("");
    setMessage("");
    if (next === "Saved pipelines") localList();
  }
  async function action(fn) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  const responses = React.useRef(new Map());
  const [rawId, showRaw] = useState(null);
  const binding = config.nodes.find((n) => n.id === preview?.id)?.data;
  const isApi = preview?.kind === "api" && responses.current.has(preview.id);
  const raw = isApi && rawId === preview.id;
  function previewMapping(id, values, response, rows) {
    responses.current.clear();
    responses.current.set(id, response);
    const mapped = {
      kind: "api",
      id,
      rows,
      title:
        values.caption ||
        config.nodes.find((n) => n.id === id)?.data.caption ||
        "API",
      output: false,
    };
    showRaw(null);
    setResults([mapped]);
    setPreview(mapped);
    const data = {
      ...config.nodes.find((n) => n.id === id)?.data,
      ...values,
      kind: "api",
    };
    const run = { ...createRun(config.name), sample: true };
    traceStep({
      run,
      id,
      data,
      rows,
      startedAt: run.startedAt,
      reads: [
        {
          sources: apiEvidence(response, data),
          readAt: run.startedAt,
          rows: rows.length,
        },
      ],
    })
      .then((provenance) => {
        const complete = { ...mapped, provenance };
        setPreview((previous) => (previous === mapped ? complete : previous));
        setResults((previous) =>
          previous.map((r) => (r === mapped ? complete : r)),
        );
      })
      .catch(() => setMessage("Run a step preview to capture lineage."));
  }
  const [progress, setProgress] = useState(null);
  const runController = React.useRef(null);
  React.useEffect(() => () => runController.current?.abort(), []);
  const [exploring, explore] = useState(false);
  async function read(key, id, input, cache, capture) {
    const sample = samples[id],
      file = files[id];
    if (key === "api") {
      const controller = runController.current;
      try {
        return await readApi(
          config.nodes.find((n) => n.id === id).data,
          (result) => {
            cache.set(id, result);
            apiEvidence(
              result,
              config.nodes.find((n) => n.id === id).data,
            ).forEach(capture);
          },
          input,
          controller
            ? { signal: controller.signal, onProgress: setProgress }
            : undefined,
        );
      } finally {
        if (controller) setProgress(null);
      }
    }
    if (key === "sample") {
      capture({
        type: "Connector sample",
        name: sample?.name
          ?.replace(/https?:\/\/[^\s]+/gi, "[URL omitted]")
          .slice(0, 180),
      });
      return validateRows(sample?.rows);
    }
    if (key === "file") {
      if (!file) throw Error("Choose a file or download a web source.");
      const sheet = config.nodes.find((n) => n.id === id)?.data.sheet;
      capture(await fileEvidence(file, sheet));
      return parseExtractFile(file, sheet);
    }
    if (!Object.hasOwn(sources, key)) {
      const source = await asset(key);
      capture(snapshotEvidence(source));
      return validateRows(source.records);
    }
    capture({ type: "Workspace table", name: key });
    return readTable((start, end) =>
      supabase
        .from(key)
        .select("*", { count: "exact" })
        .eq("company_id", company)
        .order("id")
        .range(start, end),
    );
  }
  const destination = preview?.output && !preview.loaded ? preview.kind : null;
  function describe(stop) {
    const ids = new Set();
    function visit(id) {
      if (ids.has(id)) return;
      ids.add(id);
      config.edges
        .filter((e) => e.target === id)
        .forEach((e) => visit(e.source));
    }
    if (stop) visit(stop);
    return config.nodes
      .filter((n) => !stop || ids.has(n.id))
      .map(({ data, id }) =>
        stage(data.kind) === "source"
          ? data.source === "file"
            ? files[id]?.name || "File"
            : data.source === "sample"
              ? samples[id]?.name || "sample"
              : data.kind === "api"
                ? data.caption
                : data.source || data.kind
          : data.kind,
      )
      .join(" / ");
  }
  function choose(result) {
    setPreview(result);
    setOutputName(
      config.name +
        (config.nodes.filter((n) => stage(n.data.kind) === "destination")
          .length > 1
          ? " - " +
            result.kind +
            " " +
            (config.nodes.findIndex((n) => n.id === result.id) + 1)
          : ""),
    );
  }

  function inputFor(id) {
    const edge = config.edges.find((e) => e.target === id);
    const parent = edge && config.nodes.find((n) => n.id === edge.source);
    if (!parent) return null;
    return {
      id: parent.id,
      name: parent.data.alias || parent.data.caption || parent.data.kind,
      fields: parent.data.apiMapping?.columns.map((c) => c.name.trim()) || [],
      rows: results.find((r) => r.id === parent.id)?.rows,
      load: async () => (await evaluate(parent.id, new Map())).at(-1).rows,
    };
  }
  function evaluate(stop, cache) {
    return executePipeline(config, {
      read: (key, id, input, capture) => read(key, id, input, cache, capture),
      notebook: runNotebook,
      onStep:
        cache === responses.current
          ? (id, state) => setExecution((old) => ({ ...old, [id]: state }))
          : undefined,
      stop,
      resolveNotebook: (id) =>
        NotebookStore.get(id)
          ?.cells.filter((c) => c.type === "code")
          .map((c) => c.source)
          .join("\n\n"),
    });
  }
  async function run(stop) {
    responses.current.clear();
    showRaw(null);
    setPreview(null);
    setExecution({});
    setResults([]);
    runController.current = new AbortController();
    try {
      const output = await evaluate(stop, responses.current);
      setResults(output);
      choose(output.at(-1));
    } finally {
      runController.current = null;
      setProgress(null);
    }
  }
  async function save(kind) {
    if (
      kind === "pipeline" &&
      config.nodes.some((n) => n.data.source === "sample")
    )
      throw Error(
        "Store connector samples as raw snapshots before saving a pipeline.",
      );
    if (!config.nodes.length) throw Error("Add a step before saving.");
    if (
      legacyReview &&
      !window.confirm(
        "Save a shared copy for company administrators? Review all settings for private information first. The local original stays on this device.",
      )
    )
      return;
    if (
      kind !== "pipeline" &&
      (!destination || destination !== kind || !outputName.trim())
    )
      throw Error("Choose a reviewed output and enter a name.");
    const lineage = describe(preview?.id);
    const provenance = preview?.provenance;
    if (kind !== "pipeline" && !provenance)
      throw Error("Run a preview to capture lineage before loading.");
    let receipt;
    if (!config.name.trim()) throw Error("Enter a name.");
    if ((await profile()) !== company)
      throw Error("Company changed. Reopen ETL.");
    if (kind === "products") {
      if (preview.rows.length > BATCH_ROWS)
        throw Error(
          "Review up to 1,000 product changes at a time. Filter this selection first.",
        );
      if (
        !window.confirm(
          "Apply " +
            preview.rows.length +
            " reviewed product description changes?",
        )
      )
        return;
      const savedId = await checked(
        supabase.rpc("etl_update_products", {
          provenance,
          tenant: String(company),
          edits: preview.rows,
          pipeline_name: outputName,
          lineage,
        }),
      );
      receipt = {
        snapshotId: savedId,
        name: outputName,
        kind: "run",
        batches: 1,
      };
    } else {
      const insert = snapshotInsert({
        company_id: company,
        kind,
        name: kind === "pipeline" ? config.name : outputName,
        source: kind === "pipeline" ? describe() : lineage,
        definition:
          kind === "pipeline"
            ? serializePipeline(config)
            : { ...serializePipeline(config), provenance },
        records: kind === "pipeline" ? [] : preview.rows,
      });
      const saved = await checked(
        supabase
          .from("etl_assets")
          .insert(insert)
          .select("id,created_at,author"),
      );
      if (kind !== "pipeline") {
        const root = Array.isArray(insert)
          ? saved.find((row) => row.id === insert[0].id)
          : saved[0];
        receipt = {
          snapshotId: root.id,
          name: outputName,
          kind,
          savedAt: root.created_at,
          author: root.author,
          batches: saved.length,
        };
      }
    }
    if (kind !== "pipeline") {
      const done = { ...preview, loaded: true, receipt };
      setResults((old) => old.map((r) => (r.id === done.id ? done : r)));
      setPreview(done);
    } else setLegacyReview(false);
    setMessage(labels[kind] + " saved. See Monitoring for history.");
    await catalog.refetch();
  }
  async function loadParent(id) {
    const item = await checked(
      supabase
        .from("etl_assets")
        .select(
          "id,name,kind,author,created_at,provenance:definition->provenance,batchIds:definition->batchIds",
        )
        .eq("company_id", company)
        .eq("id", id)
        .single(),
    );
    return savedEvidence({
      ...item,
      definition: { provenance: item.provenance, batchIds: item.batchIds },
    });
  }
  async function open(id, expandLineage = false) {
    const item = await asset(id);
    if (item.kind === "pipeline") {
      navigate("Builder");
      setConfig(restorePipeline(item.definition));
      resetInputs();
    } else {
      const { provenance, ...receipt } = savedEvidence(item);
      setPreview({
        rows: item.records,
        title: item.name,
        provenance,
        receipt,
        expandLineage,
      });
    }
  }
  return (
    <>
      <header>
        <div>
          <small>INTELLIGENCE / DATA OPERATIONS</small>
          <h1>{reports ? "Published datasets" : "ETL"}</h1>
        </div>
        {!reports && (
          <button
            disabled={busy}
            onClick={() => {
              navigate("Builder");
              setConfig(initial);
              resetInputs();
            }}
          >
            + New pipeline
          </button>
        )}
      </header>
      {!reports && (
        <nav>
          {tabs.map((t) => (
            <button
              key={t}
              disabled={busy}
              aria-pressed={t === tab}
              onClick={() => navigate(t)}
            >
              {t === "Builder" ? "Pipeline Builder" : t}
            </button>
          ))}
        </nav>
      )}
      {tab === "Connectors" && (
        <>
          <p>
            Sync a connector here, then select its destination table in Builder.
            These tables include previously imported records.
          </p>
          <Connectors
            onTransformSample={(rows, name, providerId, detail) => {
              const settings = {
                source: "sample",
                caption: name,
                providerName: name,
                providerId,
                sourceLabel: [detail, rows.length + " sample rows"]
                  .filter(Boolean)
                  .join(" / "),
              };
              const next = pipeline((name || "Connector") + " sample", [
                ["connector", settings],
                ["warehouse"],
              ]);
              if (
                config.nodes.length &&
                !window.confirm(
                  "Start a new pipeline from this sample? Unsaved canvas edits will be lost.",
                )
              )
                return;
              navigate("Builder");
              resetInputs();
              setSamples({ [next.nodes[0].id]: { rows, name } });
              setConfig(next);
            }}
          />
        </>
      )}
      {tab === "Ingestion" && <Ingestion />}
      {progress && (
        <div className="etl-line" role="status">
          Reading API page {progress.page} / {progress.rows.toLocaleString()}{" "}
          rows received{" "}
          <button onClick={() => runController.current?.abort()}>
            Cancel extraction
          </button>
        </div>
      )}
      {catalog.error && <p role="alert">{catalog.error.message}</p>}
      {legacyReview && tab === "Builder" && (
        <p role="status">
          Local draft for review. Confirm mapped tables and reconnect sources
          before saving.
        </p>
      )}
      {tab === "Builder" ? (
        <PipelineBuilder
          key={session}
          onCloneInputs={(ids) => {
            const copy = (old) => {
              const next = { ...old };
              ids.forEach((to, from) => {
                if (old[from]) next[to] = old[from];
              });
              return next;
            };
            setFiles(copy);
            setSamples(copy);
          }}
          graph={config}
          execution={execution}
          inputFor={inputFor}
          onApiPreview={previewMapping}
          change={(patch, layout) =>
            layout ? setConfig((old) => ({ ...old, ...patch })) : update(patch)
          }
          busy={busy}
          run={() => action(() => run())}
          previewStep={(id) => action(() => run(id))}
          save={() => action(() => save("pipeline"))}
          sources={sources}
          datasets={datasets}
          notebooks={notebooks}
          company={company}
          files={files}
          onConnector={(id, rows, name) =>
            setSamples((old) => ({ ...old, [id]: { rows, name } }))
          }
          onFile={(f, id) => {
            setFiles((old) => ({
              ...old,
              [id]: f?.size <= MAX_BYTES ? f : null,
            }));
            update({});
            if (f?.size > MAX_BYTES) setMessage("File too large.");
          }}
        />
      ) : (
        !["Connectors", "Ingestion"].includes(tab) && (
          <>
            {tab === "Monitoring" && <Automation company={company} />}
            {tab === "Saved pipelines" && local.length > 0 && (
              <section className="etl-import">
                <h2>On this device</h2>
                <p>
                  Review the original builder's local drafts before saving a
                  shared version. Reconnect external sources. Connection URLs
                  are excluded.
                </p>
                {local.map((old, i) => (
                  <button
                    disabled={busy}
                    key={i}
                    onClick={() =>
                      action(async () => {
                        const next = legacyPipeline(old);
                        navigate("Builder");
                        resetInputs();
                        setLegacyReview(true);
                        setConfig(next);
                      })
                    }
                  >
                    Review {old.name} ({old.nodes?.length || 0} steps)
                  </button>
                ))}
              </section>
            )}
            <div className="etl-line">
              <h2>
                {tab === "Monitoring"
                  ? "Saved versions and completed loads"
                  : tab}
              </h2>
              <input
                aria-label="Search datasets"
                placeholder="Search latest 200"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <button onClick={() => catalog.refetch()}>Refresh</button>
            </div>
            {library.length === 0 && !catalog.isLoading && !catalog.error && (
              <p>No saved items yet.</p>
            )}
            {library
              .filter((a) =>
                a.name.toLowerCase().includes(filter.toLowerCase()),
              )
              .map((a) => (
                <div className="etl-row" key={a.id}>
                  <button
                    disabled={busy}
                    onClick={() => action(() => open(a.id))}
                  >
                    {a.name}
                  </button>
                  <span>
                    {labels[a.kind]} · {a.row_count} rows
                  </span>
                  <span>{a.source}</span>
                  <time>{new Date(a.created_at).toLocaleString()}</time>
                  {a.kind !== "pipeline" && (
                    <button
                      disabled={busy}
                      onClick={() => action(() => open(a.id, true))}
                    >
                      View lineage
                    </button>
                  )}
                  {!reports && datasets.includes(a) && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        navigate("Builder");
                        setConfig(
                          pipeline(a.name, [
                            ["snapshot", { source: a.id, caption: a.name }],
                            ["warehouse"],
                          ]),
                        );
                      }}
                    >
                      Use as source
                    </button>
                  )}
                </div>
              ))}
          </>
        )
      )}
      {busy && (
        <p role="status">
          Working… Python and SQL may take a moment to initialize.
        </p>
      )}
      {message && (
        <p ref={!preview ? pane : null} role="status">
          {message}
        </p>
      )}
      {preview && (
        <section ref={pane}>
          {results.length > 0 && (
            <>
              <div className="etl-result-tabs">
                {results.map((r, i) => (
                  <button
                    key={r.id}
                    disabled={busy}
                    aria-pressed={preview.id === r.id}
                    onClick={() => choose(r)}
                  >
                    {i + 1}. {r.title} - {r.rows.length}{" "}
                    {r.loaded ? "(loaded)" : ""}
                  </button>
                ))}
              </div>

              {destination && (
                <div className="etl-line">
                  <input
                    aria-label="Output name"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                  />
                  <button
                    disabled={busy}
                    onClick={() => action(() => save(destination))}
                  >
                    Approve &amp; load {preview.rows.length} rows into{" "}
                    {destinations[destination]}
                  </button>
                </div>
              )}
            </>
          )}
          <h2>
            {preview.title || preview.count + " input rows"} ·{" "}
            {preview.rows.length} rows
          </h2>
          {(preview.provenance || preview.receipt) && (
            <Lineage
              key={[
                preview.provenance?.runId,
                preview.id,
                preview.receipt?.snapshotId,
                preview.expandLineage,
              ].join("/")}
              preview={preview}
              loadParent={loadParent}
            />
          )}
          {preview.log && <pre>{preview.log}</pre>}

          {isApi && (
            <p>
              {responses.current.get(preview.id).diagnostics?.pages && (
                <strong>
                  {(
                    responses.current.get(preview.id).responses || [
                      responses.current.get(preview.id),
                    ]
                  ).reduce((n, r) => n + r.diagnostics.pages, 0)}{" "}
                  pages /{" "}
                </strong>
              )}
              {responses.current.get(preview.id).responses && (
                <strong>
                  {responses.current.get(preview.id).responses.length} chained
                  request(s) /{" "}
                </strong>
              )}
              {binding?.apiMapping
                ? "Mapped output feeds the next step. Raw response shows the provider data before mapping."
                : "No mapping applied. Explore the response to select columns for the next step."}
            </p>
          )}
          <DataPreview
            title={raw ? "Raw response" : preview.title}
            key={String(preview.id) + raw}
            rows={
              raw
                ? mapSeries(responses.current.get(preview.id), null).map((v) =>
                    v && typeof v === "object" && !Array.isArray(v)
                      ? v
                      : { value: v },
                  )
                : preview.rows
            }
            order={
              !raw && isApi && binding?.apiMapping
                ? binding.apiMapping.columns.map((c) => c.name.trim())
                : undefined
            }
            toolbar={
              isApi && (
                <>
                  <button
                    className="dp-edit"
                    disabled={busy}
                    onClick={() => explore(true)}
                  >
                    Explore response
                  </button>
                  {binding?.apiMapping && (
                    <>
                      <button aria-pressed={!raw} onClick={() => showRaw(null)}>
                        Mapped output
                      </button>
                      <button
                        aria-pressed={raw}
                        onClick={() => showRaw(preview.id)}
                      >
                        Raw response
                      </button>
                    </>
                  )}
                </>
              )
            }
          />
          {isApi && exploring && (
            <ApiStudio
              company={company}
              data={binding}
              upstream={inputFor(preview.id)}
              existing={responses.current.get(preview.id)}
              close={() => explore(false)}
              apply={(values, response, rows) => {
                update({
                  nodes: config.nodes.map((n) =>
                    n.id === preview.id
                      ? { ...n, data: { ...n.data, ...values } }
                      : n,
                  ),
                });
                previewMapping(preview.id, values, response, rows);
              }}
            />
          )}
        </section>
      )}
      {tab === "Monitoring" && (
        <>
          <Pipelines />
        </>
      )}
    </>
  );
}
