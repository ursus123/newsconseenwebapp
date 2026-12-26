import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/api/supabaseEntityClient";
import { NotebookStore } from "@/components/querybuilder/NotebookStore";
import { schedulePlan, notebookBinding } from "@/services/etlAutomation";

const date = (value) => new Date(value).toLocaleString();
const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
async function checked(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
const rpc = (operation, item = {}) =>
  checked(supabase.rpc("etl_automation", { operation, item }));

export default function Automation({ company }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = ["etl-schedules", company];
  const status = useQuery({
    queryKey: key,
    queryFn: () => rpc("list"),
    refetchInterval: 15000,
    gcTime: 0,
    retry: false,
  });
  const versions = useQuery({
    queryKey: ["etl-versions", company],
    enabled: !!draft && !draft.id,
    queryFn: () =>
      checked(
        supabase
          .from("etl_assets")
          .select("id,name,created_at")
          .eq("company_id", company)
          .eq("kind", "pipeline")
          .order("created_at", { ascending: false })
          .limit(200),
      ),
  });
  async function action(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message || "Could not update schedule.");
    } finally {
      setBusy(false);
    }
  }
  function change(operation, item) {
    return action(async () => {
      await rpc(operation, item);
      if (["edit", "create"].includes(operation)) {
        setDraft(null);
        setReview(null);
      }
      await client.invalidateQueries({ queryKey: key });
    });
  }
  function selectVersion(pipelineId) {
    setReview(null);
    const version = versions.data.find((v) => v.id === pipelineId);
    setDraft({ ...draft, pipelineId, name: version?.name.slice(0, 100) || "" });
    if (!version) return;
    action(async () => {
      const { definition } = await checked(
        supabase
          .from("etl_assets")
          .select("definition")
          .eq("company_id", company)
          .eq("id", pipelineId)
          .single(),
      );
      setReview(
        schedulePlan(definition, (data) =>
          notebookBinding(data, NotebookStore.getAll()),
        ),
      );
    });
  }
  const { heartbeat, schedules = [], jobs = [] } = status.data || {};
  const field = (name) => ({
    value: draft[name],
    onChange: (e) => setDraft({ ...draft, [name]: e.target.value }),
  });
  const healthy = heartbeat && Date.now() - Date.parse(heartbeat) < 180000;
  return (
    <section className="etl-import" aria-label="Scheduled pipelines">
      <div className="etl-line">
        <h2>My schedules</h2>
        <span>
          {status.isLoading
            ? "Checking scheduler…"
            : status.error
              ? "Scheduler unavailable"
              : healthy
                ? "Scheduler active · " + date(heartbeat)
                : "Scheduler heartbeat overdue"}
        </span>
        <button
          disabled={busy || !!draft || !status.data}
          onClick={() => {
            setReview(null);
            setError("");
            setDraft({
              pipelineId: "",
              name: "",
              cadence: "daily",
              time: "08:00",
              weekday: 1,
              zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            });
          }}
        >
          New schedule
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change(
              draft.id ? "edit" : "create",
              draft.id
                ? draft
                : { ...draft, bindings: review.bindings, approved: true },
            );
          }}
        >
          <fieldset disabled={busy} className="etl-line">
            {!draft.id && (
              <label>
                Saved version{" "}
                <select
                  required
                  value={draft.pipelineId}
                  onChange={(e) => selectVersion(e.target.value)}
                >
                  <option value="">
                    {versions.error
                      ? "Could not load versions"
                      : versions.data?.length === 0
                        ? "Save a pipeline in Builder first"
                        : "Choose a saved version"}
                  </option>
                  {versions.data?.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {date(v.created_at)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Name <input required maxLength={100} {...field("name")} />
            </label>
            <label>
              Repeat{" "}
              <select {...field("cadence")}>
                <option value="hourly">Hourly</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            {draft.cadence === "weekly" && (
              <label>
                Day{" "}
                <select {...field("weekday")}>
                  {days.map((day, i) => (
                    <option key={day} value={i}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {draft.cadence === "hourly" ? (
              <label>
                Minute past the hour{" "}
                <input
                  type="number"
                  min="0"
                  max="59"
                  required
                  value={draft.time.slice(3)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      time: "00:" + e.target.value.padStart(2, "0"),
                    })
                  }
                />
              </label>
            ) : (
              <label>
                Time <input required type="time" {...field("time")} />
              </label>
            )}
            <label>
              Time zone <input required {...field("zone")} />
            </label>
            {review && (
              <label>
                <input type="checkbox" required key={draft.pipelineId} /> Allow
                unattended reads from{" "}
                {review.inputs
                  .map((i) => i.name + (i.secured ? " (saved credential)" : ""))
                  .join(", ")}{" "}
                and writes to {review.outputs.join(", ")} using this version and
                its current connections.
              </label>
            )}
            <button disabled={!draft.id && !review}>
              {draft.id ? "Save changes" : "Enable schedule"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setReview(null);
                setError("");
              }}
            >
              Close
            </button>
          </fieldset>
        </form>
      )}
      {schedules.map((s) => {
        const active = jobs.some(
          (j) =>
            j.schedule_id === s.id && ["queued", "running"].includes(j.status),
        );
        const apply = (op) => change(op, { id: s.id });
        return (
          <div className="etl-row" key={s.id}>
            <div>
              <strong>{s.name}</strong> · {s.pipeline_name} saved{" "}
              {date(s.version_at)}
              <div>
                {s.cadence} {s.cadence === "weekly" && days[s.weekday]}{" "}
                {s.cadence === "hourly"
                  ? ":" + s.at_time.slice(3, 5)
                  : s.at_time.slice(0, 5)}{" "}
                {s.zone} ·{" "}
                {s.enabled ? "Next run " + date(s.next_at) : "Paused"}
              </div>
            </div>
            <button disabled={busy || active} onClick={() => apply("run")}>
              Run now
            </button>
            {active && (
              <button disabled={busy} onClick={() => apply("cancel")}>
                Cancel run
              </button>
            )}
            <button
              disabled={busy || !!draft}
              onClick={() =>
                setDraft({
                  id: s.id,
                  name: s.name,
                  cadence: s.cadence,
                  weekday: s.weekday,
                  zone: s.zone,
                  time: s.at_time.slice(0, 5),
                })
              }
            >
              Edit
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  !s.enabled ||
                  !active ||
                  confirm("Pause and cancel the active run?")
                )
                  apply(s.enabled ? "pause" : "resume");
              }}
            >
              {s.enabled ? "Pause" : "Resume"}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Remove this schedule and cancel any active run? History will be kept.",
                  )
                )
                  apply("remove");
              }}
            >
              Remove
            </button>
          </div>
        );
      })}
      <h3>Recent scheduled runs</h3>
      {!jobs.length && (
        <p>No runs yet. The scheduler checks for queued work every minute.</p>
      )}
      {jobs.map((j) => (
        <div className="etl-row" key={j.id}>
          <div>
            <strong>
              {j.name} · {j.status}
            </strong>{" "}
            · {j.trigger_type} · {date(j.queued_at)} · Attempt {j.attempt}/3
            {j.ended_at && " · Ended " + date(j.ended_at)}
            {j.error && (
              <div>
                {j.error}{" "}
                {j.status === "queued" && "Retry after " + date(j.available_at)}
              </div>
            )}
            {j.outputs.map((o) => (
              <div key={o.id}>
                {o.kind} · {o.rows} rows · {o.id}
              </div>
            ))}
          </div>
          {j.status === "failed" && !j.archived && (
            <button
              disabled={busy}
              onClick={() => change("retry", { id: j.schedule_id })}
            >
              Retry
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
