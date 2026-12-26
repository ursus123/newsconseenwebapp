import { runScheduledJob, jobFailure } from "../src/services/etlAutomation.js";

export async function dispatch(ticket, env, send = fetch) {
  const gateway_key = env.ETL_VAULT_GATEWAY?.trim();
  if (!gateway_key || gateway_key.length < 40)
    throw Error("Gateway unavailable");
  const signal = AbortSignal.timeout(105000);
  async function rpc(token, operation, item = {}) {
    const response = await send(
      new URL("/rest/v1/rpc/etl_work", env.VITE_SUPABASE_URL),
      {
        method: "POST",
        redirect: "error",
        signal: operation === "fail" ? AbortSignal.timeout(8000) : signal,
        headers: {
          apikey: env.VITE_SUPABASE_ANON_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ gateway_key, operation, token, item }),
      },
    );
    if (!response.ok) throw Error("HTTP " + response.status);
    return response.json();
  }
  const job = await rpc(ticket, "claim");
  const call = (op, item) => rpc(job.lease, op, item);
  try {
    await runScheduledJob(job, call, (id, path, init) =>
      send(new URL("/api/etl", job.origin), {
        ...init,
        redirect: "error",
        signal: AbortSignal.any([init.signal, signal]),
        headers: { ...init.headers, "X-ETL-Step": id },
      }),
    );
  } catch (error) {
    await call("fail", jobFailure(signal.aborted ? Error("timeout") : error));
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const ticket = req.body?.ticket;
  if (
    typeof ticket !== "string" ||
    !/^([a-f0-9]{8})-([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ticket)
  )
    return res.status(400).end();
  try {
    await dispatch(ticket, process.env);
    return res.status(204).end();
  } catch {
    return res.status(503).end();
  }
}
