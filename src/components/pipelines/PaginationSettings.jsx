import React from "react";
import { modes } from "@/services/apiPagination";
export default function PaginationSettings({ value = {}, change }) {
  const { mode } = value,
    numeric = mode === "page" || mode === "offset";
  const defaults = modes[mode] || {};
  function field(label, key, placeholder = "", fallback = "", min, max) {
    return (
      <label>
        {label}
        <input
          type={min === undefined ? "text" : "number"}
          min={min}
          max={max}
          placeholder={placeholder}
          value={value[key] ?? defaults[key] ?? fallback}
          onChange={(e) => change({ ...value, [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <div className="as-pagination">
      <label>
        Pagination mode
        <select
          className="as-execution"
          value={mode || ""}
          onChange={(e) => change({ mode: e.target.value })}
        >
          <option value="">Off / single request</option>
          {Object.entries(modes).map(([key, m]) => (
            <option key={key} value={key}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      {mode ? (
        <>
          {field("Records path", "rowsPath", "Auto, e.g. data.results or $")}
          {numeric ? (
            <>
              <div className="as-page-fields">
                {field(
                  mode === "offset" ? "Offset parameter" : "Page parameter",
                  "param",
                )}
                {field("Size parameter", "sizeParam")}
              </div>
              <div className="as-page-fields">
                {field("Start", "start", "", "", 0)}
                {field("Page size", "size", "", 500, 1, 50000)}
              </div>
              <label>
                Stop when
                <select
                  className="as-execution"
                  value={value.stopShort ? "short" : "empty"}
                  onChange={(e) =>
                    change({ ...value, stopShort: e.target.value === "short" })
                  }
                >
                  <option value="empty">Page is empty</option>
                  <option value="short">Page is smaller than requested</option>
                </select>
              </label>
              <p>
                Pagination replaces matching query parameters. Use an empty page
                if the provider caps page size.
              </p>
            </>
          ) : (
            <>
              {mode === "cursor" && field("Cursor parameter", "param")}
              {field(
                mode === "next" ? "Next URL path" : "Next cursor path",
                "nextPath",
              )}
              <p>
                Stops when the next value is absent or empty.{" "}
                {mode === "next"
                  ? "Links must stay on the original HTTPS origin."
                  : "The first request uses your existing parameters."}
              </p>
            </>
          )}
          {field("Maximum pages", "maxPages", "", 100, 1, 100)}
          <p>
            Test fetches all pages. Up to 100 requests, 50,000 rows and 32 MB
            per step. The server allows 4.5 MB per response.
          </p>
        </>
      ) : (
        <p>
          Combine multiple JSON pages into one table. Choose how the provider
          returns the next page.
        </p>
      )}
    </div>
  );
}
