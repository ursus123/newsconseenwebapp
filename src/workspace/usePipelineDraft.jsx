import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { draftForStorage, readLocal, writeLocal, mergeDraft } from "./core";
import { useWorkspace, when } from "./WorkspaceCore";

const KEY = "etl.builder.v1";
function valid(d) {
  return (
    d &&
    typeof d.graph?.name === "string" &&
    Array.isArray(d.graph.nodes) &&
    Array.isArray(d.graph.edges) &&
    Number.isInteger(d.revision)
  );
}
export function usePipelineDraft(initial, company, reports, onRestore) {
  const w = useWorkspace();
  const enabled =
    !reports &&
    w?.admin &&
    w.prefs.restore &&
    String(company) === String(w.tenant);
  const scope = enabled ? w.scope : null;
  const cloud = !!scope && w.prefs.cloud;
  const [first] = useState(() => (scope ? readLocal(scope, KEY, null) : null));
  const [config, setConfig] = useState(
    () =>
      (scope && w.memory.get(KEY)) || (valid(first) ? first.graph : initial),
  );
  const [status, setStatus] = useState(valid(first) ? "Recovered draft" : "");
  const [conflict, setConflict] = useState(null);
  const [retry, refresh] = useState(0);
  const [ready, setReady] = useState(false);
  const connected = useRef(true);
  useEffect(() => {
    connected.current = true;
    return () => {
      connected.current = false;
    };
  }, []);
  const local = useRef(valid(first) ? first : null);
  const current = useRef(config);
  const [backup, setBackup] = useState(() =>
    scope ? readLocal(scope, KEY + ".backup", null) : null,
  );
  const busy = useRef(false);
  const blocked = useRef(false);
  const store = (record) => {
    local.current = record;
    if (!writeLocal(scope, KEY, record)) {
      setStatus("Device save failed");
      return false;
    }
    return true;
  };
  function replace(graph) {
    if (enabled && local.current?.graph && graph !== config) {
      setBackup(local.current.graph);
      writeLocal(scope, KEY + ".backup", local.current.graph);
    }
    setConfig(graph);
  }
  function adopt(remote) {
    const next = { ...remote, dirty: false };
    onRestore();
    current.current = next.graph;
    setConfig(next.graph);
    if (store(next)) setStatus("Synced · " + when(next.savedAt));
  }
  useLayoutEffect(() => {
    if (!enabled) return;
    w.memory.set(KEY, config);
    if (config === current.current) return;
    current.current = config;
    try {
      const graph = draftForStorage(config);
      blocked.current = false;
      const record = {
        graph,
        dirty: true,
        revision: local.current?.revision || 0,
        savedAt: new Date().toISOString(),
      };
      if (store(record)) setStatus("Saved locally · " + when(record.savedAt));
    } catch {
      blocked.current = true;
      local.current = null;
      setStatus("Session only · remove private settings or reduce draft size");
    }
  }, [config, scope]);
  useEffect(() => {
    let live = true;
    setReady(false);
    if (!cloud) return;
    w.rpc("read")
      .then((remote) => {
        if (!live || blocked.current) return;
        if (remote && !valid(remote)) throw Error("Unsupported version");
        const result = mergeDraft(local.current, remote);
        if (result.conflict) setConflict(remote);
        else if (remote && result.local !== local.current) adopt(remote);
        setReady(true);
      })
      .catch(() => {
        if (live) setStatus("Cloud unavailable · check device copy");
      });
    return () => {
      live = false;
    };
  }, [cloud, retry]);
  useEffect(() => {
    if (
      !cloud ||
      !ready ||
      conflict ||
      !local.current?.dirty ||
      blocked.current
    )
      return;
    const timer = setTimeout(async () => {
      if (busy.current) return;
      const sent = local.current;
      if (!sent?.dirty) return;
      busy.current = true;
      setStatus("Syncing…");
      try {
        const result = await w.rpc("save", {
          graph: sent.graph,
          revision: sent.revision,
        });
        if (!connected.current) return;
        if (!valid(result)) throw Error("Invalid response");
        if (!local.current) return;
        if (local.current === sent) {
          if (store({ ...result, dirty: false }))
            setStatus("Synced · " + when(result.savedAt));
        } else {
          store({ ...local.current, revision: result.revision });
          refresh((i) => i + 1);
        }
      } catch (e) {
        if (e.code === "40001") refresh((i) => i + 1);
        setStatus("Cloud save pending · retry sync");
      } finally {
        busy.current = false;
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [cloud, ready, config, conflict, retry]);
  useEffect(() => {
    const online = () => refresh((i) => i + 1);
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  const controls = enabled && (
    <div className="etl-line" role="status">
      <small>
        {conflict && cloud
          ? "Another device saved a different draft. Choose a revision to continue."
          : status || "Draft recovery on"}{" "}
        · Local files and connections may need reconnection.
      </small>
      {cloud && conflict ? (
        <>
          <button
            onClick={() => {
              replace(conflict.graph);
              adopt(conflict);
              setConflict(null);
            }}
          >
            Use cloud copy
          </button>
          <button
            onClick={() => {
              if (!local.current) return;
              setBackup(conflict.graph);
              writeLocal(scope, KEY + ".backup", conflict.graph);
              store({
                ...local.current,
                revision: conflict.revision,
                dirty: true,
              });
              setConflict(null);
            }}
          >
            Keep mine and sync
          </button>
        </>
      ) : (
        <>
          {cloud && (
            <button onClick={() => refresh((i) => i + 1)}>Check cloud</button>
          )}
          {backup && (
            <button
              onClick={() => {
                onRestore();
                replace(backup);
              }}
            >
              Restore previous draft
            </button>
          )}
        </>
      )}
    </div>
  );
  return { config, setConfig, replace, controls };
}
