import React, { useMemo, useState, useRef, useEffect } from "react";
import { Expand, Minimize2, X, Columns3, ChevronRight } from "lucide-react";
import "./DataPreview.css";

function label(value) {
  if (Array.isArray(value))
    return value.length + (value.length === 1 ? " item" : " items");
  if (value !== null && typeof value === "object")
    return (
      Object.keys(value).length +
      (Object.keys(value).length === 1 ? " field" : " fields")
    );
  return value === null ? "null" : String(value ?? "");
}
function compact(value) {
  const keys = Object.keys(value);
  const first = value[keys[0]];
  const hint =
    first != null && typeof first !== "object"
      ? String(first).slice(0, 36)
      : "";
  return label(value) + (hint ? " / " + hint : "");
}
function suggested(name, rows) {
  let width = Math.max(125, Math.min(360, name.length * 8 + 40));
  for (const row of rows.slice(0, 30))
    width = Math.max(width, Math.min(350, label(row[name]).length * 8 + 38));
  return width;
}
function Dialog({ title, close, children, full }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className={"dp-modal" + (full ? " dp-full" : "")}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <strong>{title}</strong>
        <button
          aria-label={full ? "Exit full preview" : "Close cell"}
          onClick={close}
        >
          {full ? <Minimize2 size={17} /> : <X size={17} />}
        </button>
      </header>
      {children}
    </dialog>
  );
}
function Value({ value, onOpen }) {
  const nested = value !== null && typeof value === "object";
  const text = nested ? compact(value) : label(value);
  if (nested || text.length > 12 || text.includes("\n"))
    return (
      <button
        className={nested ? "dp-nested" : "dp-value"}
        title={nested ? "Inspect value" : text.slice(0, 256)}
        onClick={onOpen}
      >
        <span>{text}</span>
        {nested && <ChevronRight size={13} />}
      </button>
    );
  return <span>{text}</span>;
}

export default function DataPreview({
  rows,
  title = "Data preview",
  toolbar,
  order,
}) {
  const [full, setFull] = useState(false);
  const [cell, inspect] = useState(null);
  const [widths, resize] = useState({});
  const [page, setPage] = useState(0);
  const drag = useRef(null);
  const names = useMemo(
    () => order || [...new Set(rows.flatMap(Object.keys))],
    [rows, order],
  );
  const auto = useMemo(
    () => names.map((n) => suggested(n, rows)),
    [names, rows],
  );
  const sizes = names.map((n, i) =>
    Object.hasOwn(widths, n) ? widths[n] : auto[i],
  );
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 100) - 1));
  const start = current * 100;
  function set(name, value) {
    resize((old) => ({ ...old, [name]: Math.min(900, Math.max(96, value)) }));
  }
  const grid = (
    <div className="dp-preview">
      <div className="dp-tools">
        {!full && toolbar}
        <span>
          {rows.length} {rows.length === 1 ? "row" : "rows"} / {names.length}{" "}
          {names.length === 1 ? "column" : "columns"}
        </span>
        {rows.length > 100 && (
          <>
            {rows.length > 200 && (
              <button disabled={!current} onClick={() => setPage(0)}>
                First
              </button>
            )}
            <button disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            <span>
              {start + 1}-{Math.min(rows.length, start + 100)}
            </span>
            <button
              disabled={start + 100 >= rows.length}
              onClick={() => setPage(current + 1)}
            >
              Next
            </button>
            {rows.length > 200 && (
              <button
                disabled={start + 100 >= rows.length}
                onClick={() => setPage(Math.ceil(rows.length / 100) - 1)}
              >
                Last
              </button>
            )}
          </>
        )}
        <button title="Fit columns to data" onClick={() => resize({})}>
          <Columns3 size={14} />
          Auto fit
        </button>
        {!full && (
          <button
            aria-label="Full screen preview"
            title="Full screen preview"
            onClick={() => setFull(true)}
          >
            <Expand size={15} />
          </button>
        )}
      </div>
      <div className="dp-scroll etl-scroll" tabIndex={0}>
        <table style={{ width: sizes.reduce((a, b) => a + b, 0) }}>
          <colgroup>
            {names.map((n, i) => (
              <col key={n} style={{ width: sizes[i] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {names.map((name, i) => (
                <th key={name} title={name}>
                  {name}
                  <span
                    role="separator"
                    tabIndex={0}
                    aria-label={"Resize " + name}
                    aria-orientation="vertical"
                    aria-valuenow={sizes[i]}
                    aria-valuemin={96}
                    aria-valuemax={900}
                    onPointerDown={(e) => {
                      drag.current = { x: e.clientX, width: sizes[i] };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (
                        drag.current &&
                        e.currentTarget.hasPointerCapture(e.pointerId)
                      )
                        set(
                          name,
                          drag.current.width + e.clientX - drag.current.x,
                        );
                    }}
                    onLostPointerCapture={() => {
                      drag.current = null;
                    }}
                    onDoubleClick={() => set(name, auto[i])}
                    onKeyDown={(e) => {
                      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                        e.preventDefault();
                        set(
                          name,
                          sizes[i] + (e.key === "ArrowRight" ? 16 : -16),
                        );
                      }
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, start + 100).map((r, i) => (
              <tr key={i}>
                {names.map((name) => (
                  <td key={name}>
                    <Value
                      value={Object.hasOwn(r, name) ? r[name] : undefined}
                      onOpen={() => inspect({ name, value: r[name] })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cell && (
        <Dialog title={cell.name} close={() => inspect(null)}>
          <pre>
            {typeof cell.value === "string"
              ? cell.value
              : JSON.stringify(cell.value, null, 2)}
          </pre>
        </Dialog>
      )}
    </div>
  );
  return full ? (
    <Dialog title={title} full close={() => setFull(false)}>
      {grid}
    </Dialog>
  ) : (
    grid
  );
}
