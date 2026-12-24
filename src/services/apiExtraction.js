export function connectionList(notebooks) {
  return Object.values(notebooks)
    .filter((n) => n?.type === "api" && n.connected === true)
    .flatMap((n) => {
      const cells = n.cells.filter((c) => c.type === "api_config");
      return cells.map((cell, index) => {
        let method = "Invalid",
          host = "",
          server = false,
          allowed = false;
        try {
          const config = JSON.parse(cell.source);
          const url = new URL(config.url);
          method = (config.method || "GET").toUpperCase();
          host = url.hostname;
          server =
            config.execution === "server" &&
            !Object.keys(config.headers || {}).length;
          allowed =
            method === "GET" &&
            url.protocol === "https:" &&
            !url.username &&
            !url.password;
        } catch {
          /* show broken connections so users can repair them in Query Builder */
        }
        return {
          notebookId: n.id,
          cellId: cell.id,
          label: n.name + (cells.length > 1 ? " / " + (index + 1) : ""),
          host,
          method,
          server,
          allowed,
        };
      });
    });
}

async function tokenForRequest() {
  const { supabase } = await import("@/api/supabaseEntityClient");
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token)
    throw Error("Sign in to use server extraction.");
  return data.session.access_token;
}
export async function fetchConnection(
  binding,
  notebooks,
  confirmRead,
  getToken = tokenForRequest,
) {
  const match = connectionList(notebooks).find(
    (n) => n.notebookId === binding.notebookId && n.cellId === binding.cellId,
  );
  if (!match?.allowed)
    throw Error(
      "Reconnect a read-only HTTPS GET source in Query Builder on this device.",
    );
  const cell = notebooks[match.notebookId].cells.find(
    (c) => c.id === match.cellId,
  );
  const config = JSON.parse(cell.source);
  const url = new URL(config.url);
  if (
    !confirmRead(
      "Read " +
        match.label +
        " from " +
        url.origin +
        (match.server
          ? " through the Newsconseen server?"
          : " using your local Query Builder connection?"),
    )
  )
    throw Error("API request canceled.");
  for (const [key, value] of Object.entries(config.params || {}))
    url.searchParams.set(key, value);

  url.hash = "";
  const response = match.server
    ? await fetch("/api/etl", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + (await getToken()),
        },
        body: JSON.stringify({ url: url.href }),
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      }).catch(() => {
        throw Error("Newsconseen extraction server unavailable or timed out.");
      })
    : await fetch(url, {
        method: "GET",
        headers: config.headers || {},
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(30000),
      });
  if (match.server && !response.ok) {
    const result = await response.json().catch(() => null);
    throw Error(
      result?.error || "Extraction service returned HTTP " + response.status,
    );
  }
  if (!response.ok)
    throw Error(
      "API request failed (HTTP " +
        response.status +
        "). Check the connection in Query Builder.",
    );
  const data = await response.json();
  return Array.isArray(data)
    ? data
    : [data?.results, data?.data, data?.items].find(Array.isArray) || [data];
}
