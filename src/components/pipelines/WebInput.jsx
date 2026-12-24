import React, { useState } from "react";
import { publicUrl } from "@/services/extractFiles";
import { Globe } from "lucide-react";

export default function WebInput({ file, attach }) {
  const [address, setAddress] = useState("");
  const [links, setLinks] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function discover(value) {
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
        if ((size += part.length) > 4500000) {
          await reader.cancel();
          throw Error("Use a file under 4.5 MB.");
        }
        chunks.push(part);
      }
      const blob = new Blob(chunks, { type });
      if (type.includes("text/html")) {
        const template = document.createElement("template");
        template.innerHTML = await blob.text();
        const found = new Map();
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
        if (!found.size)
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
      attach(new File([blob], name, { type }));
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
            setLinks([]);
            setMessage("");
          }}
        />
      </label>
      <p>
        Public HTTPS only. Discover download links or attach a direct file. URLs
        and downloads stay in this session.
      </p>
      <button
        className="flow-run"
        disabled={!address.trim() || loading}
        onClick={() => discover(address)}
      >
        <Globe size={15} />
        {loading ? "Checking..." : "Discover or download"}
      </button>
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
