import { paginate } from "./apiPagination.js";
import { readBytes, identifyFile, parsePart } from "./apiFiles.js";
import { requestSeries, mapSeries } from "./apiChain.js";
export function connectionList(notebooks) {
  return Object.values(notebooks)
    .filter((n) => n?.type === "api" && n.connected === true)
    .flatMap((n) => {
      const cells = n.cells.filter((c) => c.type === "api_config");
      return cells.map((cell, index) => {
        let method = "Invalid",
          host = "",
          server = false,
          secured = false,
          allowed = false;
        try {
          const config = JSON.parse(cell.source);
          const url = new URL(config.url);
          method = (config.method || "GET").toUpperCase();
          host = url.hostname;
          server =
            config.execution === "server" &&
            (config.publicRequest === true ||
              !Object.keys(config.headers || {}).length);
          secured = !!config.credentialId;
          allowed =
            (!secured || server) &&
            (method === "GET" ||
              (server && config.publicRequest === true && method === "POST")) &&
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
          secured,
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
export async function manageCredential(
  url,
  action,
  fields = {},
  getToken = tokenForRequest,
) {
  const provider = new URL(url);
  if (
    provider.protocol !== "https:" ||
    provider.username ||
    provider.password ||
    provider.port ||
    provider.hostname.includes("{")
  )
    throw Error("Enter a fixed HTTPS host on port 443.");
  const response = await fetch("/api/etl", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (await getToken()),
    },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ ...fields, action, url: provider.origin }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(result?.items))
    throw Error(result?.error || "Could not access credentials. Try again.");
  return result;
}
export async function fetchConnection(
  binding,
  notebooks,
  confirmRead,
  getToken = tokenForRequest,
  capture,
  input,
  options,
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
  const result = await requestSeries(
    config,
    input,
    binding.inputMode,
    confirmRead,
    (request, approve, budget) =>
      executeRequest(request, match.server, approve, getToken, match.label, {
        ...options,
        budget,
      }),
    new URL(config.url).origin +
      (match.server ? " via Newsconseen" : " via your browser"),
  );
  capture?.(result);
  return mapSeries(result, binding.apiMapping);
}
export async function executeRequest(
  config,
  server,
  confirmRead,
  getToken = tokenForRequest,
  label = "this API",
  options = {},
) {
  if (
    config.credentialId &&
    (!server || config.execution !== "server" || privateSettings(config))
  )
    throw Error(
      "Use a server connection without private URL parameters or headers for saved credentials.",
    );
  if (config.pagination?.mode) {
    let approved = false;
    return paginate(
      config,
      (page) =>
        singleRequest(
          page,
          server,
          (msg) => (approved ||= confirmRead(msg)),
          getToken,
          label,
          options.signal,
          options.transport,
        ),
      options,
    );
  }
  return singleRequest(
    config,
    server,
    confirmRead,
    getToken,
    label,
    options.signal,
    options.transport,
  );
}
async function singleRequest(
  config,
  server,
  confirmRead,
  getToken,
  label,
  signal,
  transport = fetch,
) {
  const method = (config.method || "GET").toUpperCase();
  const url = new URL(config.url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !(method === "GET" || (server && method === "POST"))
  )
    throw Error("Choose a supported public HTTPS endpoint.");
  if (
    !confirmRead(
      (method === "POST"
        ? "POST can change external data. Send this request for "
        : "Read ") +
        label +
        (config.pagination?.mode
          ? " (up to " + (config.pagination.maxPages ?? 100) + " requests)"
          : "") +
        " from " +
        url.origin +
        (server
          ? " through the Newsconseen server?"
          : " using your local Query Builder connection?"),
    )
  )
    throw Error("API request canceled.");
  for (const [key, value] of Object.entries(config.params || {}))
    url.searchParams.set(key, value);

  url.hash = "";
  const format = config.responseFormat || "json";
  const start = performance.now();
  const timeout = AbortSignal.timeout(30000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = server
    ? await transport("/api/etl", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + (await getToken()),
        },
        body: JSON.stringify({
          url: url.href,
          ...(config.credentialId ? { credentialId: config.credentialId } : {}),
          ...(format !== "json" ? { responseFormat: format } : {}),
          ...(method === "POST" ? { method, body: config.body } : {}),
          ...(Object.keys(config.headers || {}).length
            ? { headers: config.headers }
            : {}),
        }),
        credentials: "omit",
        redirect: "error",
        signal: requestSignal,
      }).catch(() => {
        throw Error("Newsconseen extraction server unavailable or timed out.");
      })
    : await fetch(url, {
        method: "GET",
        headers: config.headers || {},
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: requestSignal,
      });

  const header = (name) =>
    response.headers.get(server ? "X-ETL-" + name : name);
  const diagnostics = {
    method,
    host: url.hostname,
    receivedAt: new Date().toISOString(),
    authentication: config.credentialId ? "Saved credential" : undefined,
    mode: server ? "Newsconseen server" : "Browser",
    status: server ? header("Status") : response.status,
    serviceStatus: server ? response.status : null,
    elapsed: Math.round(performance.now() - start),
    serverTime: server ? header("Duration") : null,
    redirects: server ? header("Redirects") : null,
    contentType: header("Content-Type"),
    etag: header("ETag"),
    modified: header("Last-Modified"),
    retry: header("Retry-After"),
  };
  let text;
  if (response.ok && format !== "json") {
    try {
      const blob = await readBytes(response);
      diagnostics.bytes = blob.size;
      const name =
        header("Filename") ||
        response.headers
          .get("Content-Disposition")
          ?.match(/filename="?([^";]+)/i)?.[1] ||
        url.pathname.split("/").pop();
      const file = await identifyFile(
        blob,
        format,
        diagnostics.contentType || "",
        name || "download",
      );
      if (file)
        return await parsePart({ file, diagnostics }, config.fileOptions);
      text = await blob.text();
    } catch (error) {
      throw Object.assign(error, { diagnostics });
    }
  } else
    text = response.ok
      ? await (await readBytes(response)).text()
      : await response.text();
  diagnostics.bytes = new Blob([text]).size;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Object.assign(Error("Expected JSON. HTTP " + response.status), {
      diagnostics,
    });
  }
  if (!response.ok)
    throw Object.assign(
      Error(
        (server && data?.error) ||
          "API request failed (HTTP " + response.status + ").",
      ),
      { diagnostics },
    );
  return { data, diagnostics };
}

export function privateSettings(config) {
  const sensitive =
    /token|auth|key|secret|signature|credential|passw|session|cookie|bearer|^sig$/i;
  function privateBody(value) {
    return (
      value &&
      typeof value === "object" &&
      Object.entries(value).some(
        ([key, v]) =>
          /^(?:password|passwd|access[_-]?token|refresh[_-]?token|token|client[_-]?secret|secret|authorization|api[_-]?key|bearer|cookie)$/i.test(
            key,
          ) || privateBody(v),
      )
    );
  }
  const url = new URL(config.url);
  return !!(
    privateBody(config.body) ||
    url.username ||
    url.password ||
    url.hash ||
    [...url.searchParams.keys(), ...Object.keys(config.params || {})].some(
      (k) => sensitive.test(k),
    ) ||
    Object.keys(config.headers || {}).some(
      (k) =>
        sensitive.test(k) ||
        (!config.publicRequest && !/^accept(-language)?$/i.test(k)),
    )
  );
}
