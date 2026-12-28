import React, { useState } from "react";
import {
  GitBranch,
  ChevronDown,
  ArrowUpLeft,
  Download,
  ShieldCheck,
  Database,
  ArrowRight,
  Workflow,
  UploadCloud,
} from "lucide-react";
import { rowsHash } from "@/services/etlProvenance";
import "./Lineage.css";

const count = (n) => Number(n).toLocaleString();
function date(value) {
  return value ? new Date(value).toLocaleString() : null;
}
function Fields({ items }) {
  return (
    <dl>
      {Object.entries(items)
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{String(v)}</dd>
          </React.Fragment>
        ))}
    </dl>
  );
}
function Evidence({ source: s, follow, busy }) {
  return (
    <div className="lp-source">
      <strong>
        {[s.type, s.host || s.name || s.provider].filter(Boolean).join(" / ")}
      </strong>
      <Fields
        items={{
          Provider: s.host && s.provider,
          Dataset: s.dataset,
          Creator: s.organization,
          DOI: s.doi,
          Publisher: s.publisher,
          Version: s.version,
          License: s.license,
          Method: s.method,
          Execution: s.execution,
          Authentication: s.authenticated ? "Saved credential" : null,
          Received: date(s.receivedAt),
          "HTTP status": s.status,
          Pages: s.pages,
          "Provider rows": s.records,
          "Response path": s.path,
          "Selected fields": s.selectedColumns,
          File: s.file,
          Worksheet: s.sheet,
          "Header row": s.headerRow,
          "Data rows": s.firstRow ? s.firstRow + " to " + s.lastRow : null,
          "Web table": s.table,
          Bytes: s.bytes == null ? null : count(s.bytes),
          "File SHA-256": s.sha256,
          Snapshot: s.snapshotId,
          Saved: date(s.savedAt),
          "Source run": s.runId,
        }}
      />
      {s.snapshotId && (
        <button disabled={busy} onClick={() => follow(s.snapshotId)}>
          <ArrowUpLeft size={14} />
          Trace source snapshot
        </button>
      )}
    </div>
  );
}
function save(record) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }),
  );
  link.download =
    "lineage-" +
    record.provenance.runId +
    "-" +
    record.provenance.outputId +
    ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const stages = {
  source: ["Extract", Database],
  transform: ["Transform", Workflow],
  destination: ["Load", UploadCloud],
};
export default function Lineage({ preview, loadParent, onVerify }) {
  const [open, setOpen] = useState(!!preview.expandLineage);
  const [history, setHistory] = useState([]);
  const [status, message] = useState(""),
    [busy, setBusy] = useState(false);
  const record = history.at(-1) || {
    ...preview.receipt,
    provenance: preview.provenance,
  };
  const p = record.provenance;
  const steps = p?.version === 1 && Array.isArray(p.steps) ? p.steps : [];
  const last = steps.at(-1);
  const locations = new Map(steps.map((s, i) => [s.id, i + 1]));
  async function follow(id) {
    if (
      history.some((r) => r.snapshotId === id) ||
      preview.receipt?.snapshotId === id
    ) {
      message("This snapshot is already open.");
      return;
    }
    setBusy(true);
    message("");
    try {
      const parent = await loadParent(id);
      setHistory((old) => [...old, parent]);
    } catch {
      message("This source snapshot is unavailable for your account.");
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    setBusy(true);
    message("Checking all rows...");
    try {
      const actual = await rowsHash(preview.rows);
      if (record.snapshotId)
        onVerify?.(record.snapshotId, actual === last.sha256);
      message(
        actual === last.sha256
          ? "All " +
              count(preview.rows.length) +
              " rows match the recorded checksum."
          : "Checksum mismatch. The available rows differ from the recorded output.",
      );
    } catch {
      message("The checksum could not be calculated.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lp">
      <button
        className="lp-heading"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <GitBranch size={17} />
        <strong>Data lineage</strong>
        <span>
          {record.snapshotId ? "Saved" : p?.sample ? "API sample" : "Preview"}
        </span>
        {last && (
          <small>
            {steps.length} {steps.length === 1 ? "step" : "steps"} /{" "}
            {count(last.rows)} rows
          </small>
        )}
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="lp-body" key={history.length}>
          {history.length > 0 && (
            <button
              disabled={busy}
              onClick={() => {
                setHistory(history.slice(0, -1));
                message("");
              }}
            >
              <ArrowUpLeft size={14} />
              Back to previous dataset
            </button>
          )}
          <div className="lp-main">
            <div>
              <h3>{record.name || p?.pipeline || preview.title}</h3>
              <small>
                {record.savedAt
                  ? "Saved " + date(record.savedAt)
                  : p?.startedAt
                    ? "Started " + date(p.startedAt)
                    : ""}
              </small>
            </div>
            {last && (
              <div className="lp-tools">
                {!history.length && (
                  <button disabled={busy} onClick={verify}>
                    <ShieldCheck size={15} />
                    Verify rows
                  </button>
                )}
                <button onClick={() => save(record)}>
                  <Download size={15} />
                  Export lineage
                </button>
              </div>
            )}
          </div>
          {status && <p role="status">{status}</p>}
          {!last ? (
            <p>Detailed lineage was not recorded for this dataset.</p>
          ) : (
            <>
              {p.sample && (
                <p>
                  This sample covers the configured API response. Run the
                  pipeline to trace all inputs.
                </p>
              )}
              <div className="lp-grid">
                <div className="lp-steps">
                  {steps.map((step, index) => {
                    const [stage, Icon] =
                      stages[step.stage] || stages.transform;
                    const inputs = step.parents.map((id) => locations.get(id));
                    return (
                      <details
                        className="lp-step"
                        key={step.id}
                        data-stage={step.stage}
                        open={index === 0}
                      >
                        <summary>
                          <span className="lp-icon">
                            <Icon size={16} />
                          </span>
                          <div>
                            <small>
                              {stage}
                              {inputs.length
                                ? " / From " +
                                  inputs.map((i) => "#" + i).join(", ")
                                : ""}
                            </small>
                            <strong>
                              #{index + 1} {step.label || step.operation}
                            </strong>
                          </div>
                          <span className="lp-count">
                            {step.inputRows.length > 0 && (
                              <>
                                {step.inputRows.map(count).join(" + ")}{" "}
                                <ArrowRight size={13} />
                              </>
                            )}
                            {count(step.rows)} rows
                          </span>
                          <ChevronDown size={15} />
                        </summary>
                        <div className="lp-detail">
                          {step.reads.map((read, i) => (
                            <React.Fragment key={i}>
                              <small>
                                {count(read.rows)} rows{" "}
                                {read.cached ? "reused" : "read"} /{" "}
                                {date(read.readAt)}
                              </small>
                              {read.sources.map((s, j) => (
                                <Evidence
                                  key={j}
                                  source={s}
                                  busy={busy}
                                  follow={follow}
                                />
                              ))}
                            </React.Fragment>
                          ))}
                          <Fields
                            items={{
                              Operation: step.operation,
                              Filter: step.column
                                ? [step.column, step.operator].join(" ")
                                : step.filtered
                                  ? "Applied"
                                  : null,
                              "Row limit": step.limit,
                              Join: step.joinType,
                              "Required fields": step.required,
                              Completed: date(step.finishedAt),
                              Elapsed:
                                new Date(step.finishedAt) -
                                new Date(step.startedAt) +
                                " ms",
                              ...Object.fromEntries(
                                step.scriptHashes.map((hash, i) => [
                                  "Script " + (i + 1) + " SHA-256",
                                  hash,
                                ]),
                              ),
                              "Rows SHA-256": step.sha256,
                            }}
                          />
                        </div>
                      </details>
                    );
                  })}
                </div>
                <aside>
                  <h4>Run details</h4>
                  <Fields
                    items={{
                      Pipeline: p.pipeline,
                      "Run ID": p.runId,
                      Schedule: p.automation?.name,
                      "Scheduled job": p.automation?.jobId,
                      Trigger: p.automation?.trigger,
                      "Pipeline version": p.automation?.versionId,
                      Started: date(p.startedAt),
                      "Step finished": date(last.finishedAt),
                      "Snapshot ID": record.snapshotId,
                      "Loaded by": record.author,
                      "Stored batches": record.batches,
                      "Output SHA-256": last.sha256,
                    }}
                  />
                  <p>
                    Checksums cover the ordered output rows. The export includes
                    metadata only.
                  </p>
                </aside>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
