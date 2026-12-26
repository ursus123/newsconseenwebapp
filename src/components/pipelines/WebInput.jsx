import { markDownload } from "@/services/etlProvenance";
import { MAX_BYTES, MAX_ROWS } from "@/services/etlLimits";
import React, { useState } from "react";
import { publicUrl } from "@/services/extractFiles";
import { Globe } from "lucide-react";

export default function WebInput({ file, attach }) {
  const [address, setAddress] = useState("");
  const [links, setLinks] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [tables, setTables] = useState([]);
  const current = React.useRef(null),
    download = React.useRef(null);
  React.useEffect(
    () => () => {
      current.current = null;
    },
    [],
  );
  async function discover(value) {
    const request = Symbol();
    current.current = request;
    setTables([]);
    setLoading(true);
    setMessage("");
    setLinks([]);
    try {
      const url = publicUrl(value);
      const response = await fetch(url, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      const type = response.headers.get("content-type") || "";
      const reader = response.body.getReader(),
        chunks = [];
      let size = 0;
      while (true) {
        const { value: part, done } = await reader.read();
        if (done) break;
        if ((size += part.length) > MAX_BYTES) {
          await reader.cancel();
          throw Error("Use a file under 32 MB.");
        }
        chunks.push(part);
      }
      const blob = new Blob(chunks, { type });
      if (current.current !== request) return;
      download.current = {
        host: url.hostname,
        receivedAt: new Date().toISOString(),
      };
      if (type.includes("text/html")) {
        const template = document.createElement("template");
        template.innerHTML = await blob.text();
        const found = new Map();
        const available = Array.from(
          template.content.querySelectorAll("table"),
        ).filter(
          (t) =>
            t.rows.length > 1 && !t.querySelector("[colspan],[rowspan],table"),
        );
        setTables(available);
        for (const a of template.content.querySelectorAll("a[href]")) {
          try {
            const link = publicUrl(a.getAttribute("href"), url);
            if (/\.(csv|xlsx?|json)$/i.test(link.pathname))
              found.set(
                link.href,
                link.hostname + " / " + link.pathname.split("/").pop(),
              );
          } catch {
            continue;
          }
        }
        setLinks([...found]);
        if (!found.size && !available.length)
          setMessage(
            "No CSV, Excel or JSON links found. Try a direct file URL.",
          );
        return;
      }
      let name = url.pathname.split("/").pop() || "download";
      if (!/\.(csv|xlsx?|json)$/i.test(name)) {
        const ext = type.includes("json")
          ? "json"
          : type.includes("csv")
            ? "csv"
            : type.includes("spreadsheetml")
              ? "xlsx"
              : type.includes("ms-excel")
                ? "xls"
                : "";
        if (!ext) throw Error("Use a CSV, Excel or JSON download link.");
        name += "." + ext;
      }
      if (current.current !== request) return;
      attach(markDownload(new File([blob], name, { type }), download.current));
      setAddress(url.href);
    } catch (error) {
      setMessage(
        error instanceof TypeError
          ? "Check the URL. If the site blocks browser access, download the file and use Files."
          : error.message,
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <label>
        Website or file URL
        <input
          type="url"
          placeholder="https://example.org/results"
          disabled={loading}
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setTables([]);
            setLinks([]);
            setMessage("");
          }}
        />
      </label>
      <p>
        Public HTTPS only. Find tables and download links or attach a direct
        file. URLs and downloads stay in this session.
      </p>
      <button
        className="flow-run"
        disabled={!address.trim() || loading}
        onClick={() => discover(address)}
      >
        <Globe size={15} />
        {loading ? "Checking..." : "Discover or download"}
      </button>
      {tables.length > 0 && (
        <label>
          Page tables
          <select
            value=""
            onChange={(e) => {
              const index = Number(e.target.value);
              const rows = Array.from(tables[index].rows, (r) =>
                Array.from(r.cells, (c) => c.textContent.trim()),
              );
              const headers = rows.shift();
              if (
                headers.includes("") ||
                new Set(headers).size !== headers.length ||
                rows.some((r) => r.length !== headers.length)
              ) {
                setMessage(
                  "Choose a table with unique column names and matching rows.",
                );
                return;
              }
              const records = rows.map((r) =>
                Object.fromEntries(headers.map((h, i) => [h, r[i]])),
              );
              const file = new File(
                [JSON.stringify(records)],
                "table-" + (index + 1) + ".json",
                { type: "application/json" },
              );
              if (records.length > MAX_ROWS || file.size > MAX_BYTES) {
                setMessage("This table exceeds the 50,000 row or 32 MB limit.");
                return;
              }
              setMessage("");
              attach(
                markDownload(file, { ...download.current, table: index + 1 }),
              );
            }}
          >
            <option value="" disabled>
              Choose a table
            </option>
            {tables.map((t, i) => (
              <option key={i} value={i}>
                {t.caption?.textContent || "Table " + (i + 1)} /{" "}
                {t.rows.length - 1} rows
              </option>
            ))}
          </select>
        </label>
      )}
      {links.length > 0 && (
        <label>
          Available downloads
          <select value="" onChange={(e) => discover(e.target.value)}>
            <option disabled value="">
              Choose a file ({links.length})
            </option>
            {links.map(([href, label]) => (
              <option key={href} value={href}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {message && <p role="alert">{message}</p>}
      <p role="status">
        {file ? "Attached for preview: " + file.name : "No file attached"}
      </p>
    </>
  );
}
