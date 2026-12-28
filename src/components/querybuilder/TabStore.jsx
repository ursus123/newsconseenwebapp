// Persistent tab store – keeps SQL editor tabs in localStorage
const KEY = "qb_tabs";
const ACTIVE_KEY = "qb_active_tab";

function load(key = KEY) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [
    {
      id: "1",
      name: "query_1.sql",
      sql: "SELECT * FROM enterprises WHERE status = 'active'",
      savedQueryId: null,
    },
  ];
}

function save(tabs, key = KEY) {
  try {
    localStorage.setItem(key, JSON.stringify(tabs));
  } catch {}
}

export const TabStore = {
  forScope(scope) {
    const key = (scope || "anonymous") + "/" + KEY,
      active = (scope || "anonymous") + "/" + ACTIVE_KEY;
    return {
      getTabs: () => load(key),
      setTabs: (tabs) => save(tabs, key),
      getActiveId: () => {
        try {
          return localStorage.getItem(active) || load(key)[0]?.id || "1";
        } catch {
          return "1";
        }
      },
      setActiveId: (id) => {
        try {
          localStorage.setItem(active, id);
        } catch {}
      },
    };
  },
  getTabs: () => load(),
  getActiveId: () => {
    try {
      return localStorage.getItem(ACTIVE_KEY) || load()[0]?.id || "1";
    } catch {
      return "1";
    }
  },
  setTabs: (tabs) => {
    save(tabs);
  },
  setActiveId: (id) => {
    try {
      localStorage.setItem(ACTIVE_KEY, id);
    } catch {}
  },
};
