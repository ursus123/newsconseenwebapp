import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { scopeOf, readLocal, writeLocal, recentAfter } from "./core";
import { NotebookStore } from "@/components/querybuilder/NotebookStore";
import { UploadedDataStore } from "@/components/querybuilder/UploadedDataStore";
import { createQueryTransfer } from "./core";
import { routeGuides } from "./routeGuides";
import { supabase } from "@/api/supabaseEntityClient";

const guides = {
  Dashboard: "Select a date range and compare the relevant metrics.",
  Settings: "Open Workspace preferences to manage recovery, activity and sync.",
  Products: "Search for a product, then open its details to review inventory.",
  People: "Search for a person or adjust the group and filter controls.",
  Tasks: "Review tasks assigned to you and check their status before updating.",
  Connectors:
    "Choose a provider and review its required permissions. Keep credentials out of chat.",
  DataModels:
    "Inspect available data sources and schemas before selecting fields.",
  OperationalUnits: "Review unit membership and scope before making changes.",
  CompanyGraphHome:
    "Inspect the source evidence for a relationship before suggesting changes.",
};
const Core = createContext(null);
export const useWorkspace = () => useContext(Core);
export const useQueryTransfer = () => useWorkspace()?.sendQuery ?? (() => {});
export function WorkspaceRoot({ user, children }) {
  const scope = scopeOf(user);
  return (
    <Session key={scope || "anonymous"} user={user} scope={scope}>
      {children}
    </Session>
  );
}
function Session({ scope, user, children }) {
  const cache = useQueryClient();
  const [transfer] = useState(createQueryTransfer);
  const [bound, bind] = useState(false);
  useLayoutEffect(() => {
    NotebookStore.bind(scope);
    bind(true);
    return () => {
      NotebookStore.bind(null);
      UploadedDataStore.reset();
      transfer.takeQuery();
      cache.clear();
    };
  }, [scope]);
  const { pathname } = useLocation();
  const page = Object.keys(routeGuides).find(key =>
    "/" + key.toLowerCase() === pathname.replace(/\/$/, "").toLowerCase()
  ) || "";
  const memory = useRef(new Map()).current;
  const [recent, setRecent] = useState(() => readLocal(scope, "recent", []));
  const [prefs, setPrefs] = useState(() => ({
    restore: true,
    history: true,
    cloud: false,
    pins: [],
    hidden: [],
    ...readLocal(scope, "preferences", {}),
  }));
  useEffect(() => {
    if (!prefs.restore) memory.clear();
  }, [prefs.restore, memory]);
  const [context, publish] = useState(null);
  const [pin, setPin] = useState(null);
  const [chat, setChat] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [panel, setPanel] = useState(false);
  const [pending, setPending] = useState(null);
  const [sync, setSync] = useState("Local history");
  const admin = ["admin", "super_admin"].includes(user?.role);
  const rpc = useCallback(
    async (operation, item = {}) => {
      const { data, error } = await supabase.rpc("workspace_core", {
        operation,
        item,
        tenant: String(user.company_id),
        actor: user.id,
      });
      if (error) throw error;
      return data;
    },
    [scope],
  );
  const track = useCallback(
    (action, resourceId = null, kind = "page", route = page) => {
      if (!scope || !prefs.history) return;
      const event = {
        action,
        page: route,
        resourceId,
        kind,
        at: new Date().toISOString(),
      };
      setRecent((old) => recentAfter(old, event));
      if (prefs.cloud)
        rpc("event", event)
          .then(() => setSync("Activity synced"))
          .catch(() => setSync("Activity saved on this device only"));
    },
    [scope, page, prefs.history, prefs.cloud, rpc],
  );
  useEffect(() => {
    if (scope && prefs.history && prefs.cloud) {
      let live = true;
      rpc("history")
        .then((events) => {
          if (live)
            setRecent((old) =>
              [
                ...events,
                ...old.flatMap((i) =>
                  [
                    "opened",
                    "used",
                    "verified",
                    "failed",
                    "saved",
                    "executed",
                    "succeeded",
                  ]
                    .filter((k) => i[k])
                    .map((k) => ({ ...i, action: k, at: i[k] })),
                ),
              ]
                .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
                .reduce(
                  (list, e) =>
                    recentAfter(list, {
                      page: e.page,
                      kind: e.kind,
                      resourceId: e.resourceId,
                      action: e.action,
                      at: e.at,
                    }),
                  [],
                ),
            );
        })
        .catch(() => {
          if (live) setSync("Cloud history unavailable");
        });
      return () => {
        live = false;
      };
    }
  }, [prefs.cloud, prefs.history, rpc]);
  useEffect(() => {
    if (scope && !writeLocal(scope, "recent", recent))
      setSync("History in memory only");
  }, [scope, recent]);
  useEffect(() => {
    if (scope) writeLocal(scope, "preferences", prefs);
  }, [scope, prefs]);
  useEffect(() => {
    if (page) track("opened");
  }, [page]);
  const lastWork = recent.find((i) => i.page !== page);
  const active =
    context?.page === page
      ? context
      : {
          page,
          evidence: lastWork
            ? "Recent activity on " +
              lastWork.page +
              " (" +
              lastWork.action +
              ", " +
              when(lastWork.at) +
              ")."
            : "",
          guide:
            guides[page] ||
            routeGuides[page] ||
            "Choose a record or open a view to inspect its details.",
        };
  const session = useRef(null);
  if (!session.current) session.current = crypto.randomUUID();
  const value = {
    ...transfer,
    session,
    actor: user?.id,
    tenant: user?.company_id,
    scope,
    page,
    memory,
    prefs,
    setPrefs,
    recent,
    setRecent,
    track,
    rpc,
    active,
    publish,
    pin,
    setPin,
    chat,
    setChat,
    prompt,
    setPrompt,
    panel,
    setPanel,
    pending,
    setPending,
    admin,
    sync,
  };
  return (
    <Core.Provider value={scope ? value : null}>
      {bound && children}
    </Core.Provider>
  );
}

export function usePageContext(details) {
  const w = useWorkspace();
  const publish = w?.publish,
    page = w?.page;
  const key = JSON.stringify(details);
  useLayoutEffect(() => {
    if (!publish) return;
    const ctx = { ...details, page };
    publish(ctx);
    return () => publish((old) => (old === ctx ? null : old));
  }, [publish, page, key]);
}

// Only opt-in view values survive reload. Editors can keep transient values in memory.
export function useWorkspaceState(key, initial, durable = false) {
  const w = useWorkspace();
  const id = (w?.page || "") + "/" + key;
  const [value, set] = useState(() => {
    const fallback = () =>
      typeof initial === "function" ? initial() : initial;
    if (!w?.prefs.restore) return fallback();
    if (w.memory.has(id)) return w.memory.get(id);
    return durable
      ? (readLocal(w.scope, id, undefined) ?? fallback())
      : fallback();
  });
  useLayoutEffect(() => {
    if (!w) return;
    if (w.prefs.restore) w.memory.set(id, value);
    else w.memory.delete(id);
    if (durable) writeLocal(w.scope, id, w.prefs.restore ? value : undefined);
  }, [id, value, w?.prefs.restore, w?.scope]);
  return [value, set];
}
export function WorkspaceScroll({ children }) {
  const w = useWorkspace(),
    ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!w?.prefs.restore) return;
    const key = "scroll/" + w.page;
    const top = w.memory.get(key) || 0;
    el.scrollTop = top;
    const listener = () => w.memory.set(key, el.scrollTop);
    el.addEventListener("scroll", listener);
    return () => el.removeEventListener("scroll", listener);
  }, [w?.page, w?.prefs.restore]);
  return (
    <div ref={ref} className="flex-1 overflow-y-auto flex flex-col">
      {children}
    </div>
  );
}
export const when = (date) => (date ? new Date(date).toLocaleString() : "—");
export function RecentWork({ settings = false }) {
  const w = useWorkspace(),
    go = useNavigate();
  const [error, setError] = useState("");
  if (!w) return null;
  const identity = (i) => i.page + "/" + (i.resourceId || "");
  const pinned = (i) => w.prefs.pins.includes(identity(i));
  const items = w.recent
    .filter(
      (i) =>
        !w.prefs.hidden.includes(identity(i)) &&
        i.page !== w.page &&
        Object.hasOwn(routeGuides, i.page) &&
        (!i.resourceId || (w.admin && i.page === "ETL")),
    )
    .sort((a, b) => Number(pinned(b)) - Number(pinned(a)))
    .slice(0, 8);
  async function clear() {
    if (w.prefs.cloud) {
      try {
        await w.rpc("clear");
      } catch {
        setError("Cloud history could not be cleared.");
        return;
      }
    }
    w.setRecent([]);
    w.setPrefs({ ...w.prefs, pins: [], hidden: [] });
  }
  return (
    <details
      className="mb-4 rounded-xl border bg-white p-3 text-sm"
      open={settings || undefined}
    >
      <summary className="cursor-pointer font-semibold text-teal-800">
        {settings ? "Workspace preferences" : "Continue working"}
      </summary>
      {settings && (
        <div className="grid gap-3 py-3">
          {[
            ["restore", "Remember eligible views and drafts on this device"],
            ["history", "Record personal activity"],
            [
              "cloud",
              "Sync new activity and eligible ETL drafts to my organization",
            ],
          ].map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={!!w.prefs[key]}
                onChange={(e) =>
                  w.setPrefs({ ...w.prefs, [key]: e.target.checked })
                }
              />{" "}
              {label}
            </label>
          ))}
          {!!w.prefs.hidden.length && (
            <button onClick={() => w.setPrefs({ ...w.prefs, hidden: [] })}>
              Show hidden resources
            </button>
          )}
          <small>
            Cloud drafts may include transformation scripts. Keep credentials
            out of scripts. Turning off sync leaves existing copies in place.
          </small>
          <button onClick={clear} className="text-left text-red-700">
            Clear personal recents
            {w.prefs.cloud ? " across devices" : " on this device"}
          </button>
          <span role="status">{error || w.sync}</span>
        </div>
      )}
      {!settings && !items.length && (
        <p>Recent pages and datasets will appear here.</p>
      )}
      {!settings &&
        items.map((i) => (
          <div key={identity(i)} className="flex gap-3 items-center border-t">
            <button
              className="flex w-full flex-wrap justify-between gap-2 border-t py-2 text-left hover:bg-teal-50"
              key={i.page + i.resourceId}
              onClick={() => {
                w.setPending(i.resourceId ? i : null);
                w.setPanel(false);
                go("/" + i.page);
              }}
            >
              <span>
                {i.page}
                {i.resourceId
                  ? " · " + i.kind + " · " + i.resourceId.slice(0, 8)
                  : ""}
              </span>
              <span>
                {i.action} · {when(i.at)}
              </span>
            </button>
            <button
              aria-label={(pinned(i) ? "Unpin " : "Pin ") + i.page}
              className="text-teal-800"
              onClick={() =>
                w.setPrefs({
                  ...w.prefs,
                  pins: pinned(i)
                    ? w.prefs.pins.filter((k) => k !== identity(i))
                    : [...w.prefs.pins, identity(i)],
                })
              }
            >
              {pinned(i) ? "Unpin" : "Pin"}
            </button>
            <button
              aria-label={"Hide " + i.page}
              onClick={() =>
                w.setPrefs({
                  ...w.prefs,
                  hidden: [...w.prefs.hidden, identity(i)],
                })
              }
            >
              Hide
            </button>
          </div>
        ))}
    </details>
  );
}
