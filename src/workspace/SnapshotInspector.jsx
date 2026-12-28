import React from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/api/supabaseEntityClient";
import { resolveAsset } from "./asset";

export default function SnapshotInspector({company, scope}) {
  const {search} = useLocation();
  const params = new URLSearchParams(search);
  const id = params.get("snapshot");
  const saved = params.get("saved");
  const kind = params.get("kind");
  const {data, isFetching, isError} = useQuery({
    queryKey: ["inspect-snapshot", scope, company, id, saved, kind],
    enabled: Boolean(id && company && scope),
    retry: false, gcTime: 0,
    queryFn: async () => {
      const asset = await resolveAsset(supabase, company, id, {saved,kind});
      return {name:asset.name, count:asset.records.length, fields:Object.keys(asset.records[0] || {})};
    }
  });
  if (!id) return null;
  return <section className="p-3 text-xs text-white break-all max-h-48 overflow-auto" aria-live="polite">
    <strong>Warehouse snapshot · Read only</strong>
    {isError || !company || !scope ? <p>Version unavailable. Check access or reopen from Warehouse.</p>
      : isFetching || !data ? <p>Checking access…</p>
      : <><p>{data.name} · {data.count} rows</p><p>{saved}</p><p>{id}</p>
        <p>First row fields · {data.fields.join(", ") || "None"}</p>
        <p>This preview is separate from SQL tables.</p></>}
  </section>;
}
