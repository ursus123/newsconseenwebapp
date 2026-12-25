import React, { useState, useRef, useEffect } from "react";
import { KeyRound, ChevronDown, Plus, LockKeyhole } from "lucide-react";
import { manageCredential } from "@/services/apiExtraction";

const methods = {
  header: "API key in header",
  query: "API key in query",
  bearer: "Bearer token",
  basic: "Basic authentication",
};

export function credentialOrigin(url) {
  try {
    const u = new URL(url);
    if (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.hostname.includes("{") &&
      u.hostname.includes(".")
    )
      return u.origin;
  } catch {
    /* Allow editing a partial URL. */
  }
  return "";
}

export default function ApiCredentials({
  origin,
  id,
  change,
  managing,
  onManaging,
  onEditing,
}) {
  const [open, toggle] = useState(false);
  const [items, setItems] = useState(null);
  const [action, edit] = useState("");
  const [method, choose] = useState("header");
  const [message, status] = useState("");
  const [error, fail] = useState("");
  const secret = useRef(null),
    username = useRef(null),
    label = useRef(null),
    field = useRef(null);
  const current = items?.find((item) => item.id === id);
  useEffect(() => {
    if (!open || !origin || items !== null) return;
    let active = true;
    manageCredential(origin, "list")
      .then((result) => {
        if (active) setItems(result.items);
      })
      .catch((e) => {
        if (active) {
          fail(e.message);
          setItems([]);
        }
      });
    return () => {
      active = false;
    };
  }, [open, origin, items]);
  function start(next) {
    edit(next);
    onEditing(!!next);
    status("");
    fail("");
    choose(next === "rotate" ? current.method : "header");
  }
  async function submit(op) {
    if (
      op === "revoke" &&
      !window.confirm(
        "Revoke " +
          current.label +
          " for " +
          origin +
          "? Pipelines using this credential will stop until reconfigured.",
      )
    )
      return;
    if (
      op === "rotate" &&
      !window.confirm(
        "Replace the secret for all connections using " + current.label + "?",
      )
    )
      return;
    const input =
      op === "revoke"
        ? { id }
        : {
            method,
            value: secret.current.value,
            username: username.current?.value,
            ...(op === "rotate"
              ? { id }
              : { label: label.current.value, field: field.current?.value }),
          };
    if (secret.current) secret.current.value = "";
    fail("");
    status("");
    onManaging(true);
    try {
      const result = await manageCredential(origin, op, input);
      setItems(result.items);
      change(op === "revoke" ? undefined : result.id);
      edit("");
      onEditing(false);
      status(
        op === "revoke"
          ? "Credential revoked."
          : op === "rotate"
            ? "Credential replaced. Test the connection again."
            : "Credential saved. Test the connection to continue.",
      );
    } catch (e) {
      fail(e.message);
    } finally {
      onManaging(false);
    }
  }
  return (
    <div className="as-auth">
      <button
        className="as-auth-toggle"
        aria-expanded={open}
        disabled={managing}
        onClick={() => {
          toggle(!open);
          start("");
          if (!open) setItems(null);
        }}
      >
        <KeyRound size={15} />
        <strong>Authentication</strong>
        <span>{id ? current?.label || "Saved" : "None"}</span>
        <ChevronDown size={14} />
      </button>
      {open &&
        (!origin ? (
          <p>Enter the provider's HTTPS endpoint first.</p>
        ) : (
          <>
            <p className="as-auth-host">
              <LockKeyhole size={13} /> {new URL(origin).host}
            </p>
            {items === null ? (
              <p role="status">Loading your credentials...</p>
            ) : !action ? (
              <>
                <label>
                  Credential
                  <select
                    disabled={managing}
                    value={id || ""}
                    onChange={(e) => {
                      change(e.target.value || undefined);
                      start("");
                    }}
                  >
                    <option value="">No authentication</option>
                    {id && !current && (
                      <option value={id} disabled>
                        Unavailable for this provider
                      </option>
                    )}
                    {items.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                {current && (
                  <>
                    <p>
                      {methods[current.method]} {current.field} / Updated{" "}
                      {new Date(current.updatedAt).toLocaleDateString()}
                    </p>
                    <div className="as-actions">
                      <button
                        disabled={managing}
                        onClick={() => start("rotate")}
                      >
                        Replace secret
                      </button>
                      <button
                        disabled={managing}
                        className="as-revoke"
                        onClick={() => submit("revoke")}
                      >
                        Revoke
                      </button>
                    </div>
                  </>
                )}
                <button
                  disabled={managing}
                  className="as-add-key"
                  onClick={() => start("create")}
                >
                  <Plus size={14} /> New credential
                </button>
              </>
            ) : (
              <fieldset disabled={managing} className="as-key-fields">
                {action === "create" ? (
                  <>
                    <label>
                      Credential name
                      <input
                        maxLength={80}
                        placeholder="Research access"
                        ref={label}
                        autoComplete="off"
                      />
                    </label>
                    <label>
                      Authentication type
                      <select
                        value={method}
                        onChange={(e) => choose(e.target.value)}
                      >
                        {Object.entries(methods).map(([v, name]) => (
                          <option key={v} value={v}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {["header", "query"].includes(method) && (
                      <label>
                        {method === "header"
                          ? "Header name"
                          : "Query parameter"}
                        <input
                          ref={field}
                          key={method}
                          defaultValue={
                            method === "header" ? "X-API-Key" : "api_key"
                          }
                        />
                      </label>
                    )}
                  </>
                ) : (
                  <strong>Replace secret for {current.label}</strong>
                )}
                {method === "basic" && (
                  <label>
                    Username
                    <input ref={username} autoComplete="off" />
                  </label>
                )}
                <label>
                  {method === "basic"
                    ? "Password"
                    : method === "bearer"
                      ? "Access token"
                      : "API key"}
                  <input
                    key={method}
                    type="password"
                    autoComplete="new-password"
                    ref={secret}
                    maxLength={4096}
                  />
                </label>
                {method === "query" && (
                  <p>
                    Query keys can appear in provider logs. Prefer a header when
                    supported.
                  </p>
                )}
                {method === "bearer" && (
                  <p>
                    Paste the token without the Bearer prefix. Replace expired
                    tokens here.
                  </p>
                )}
                <div className="as-actions">
                  <button className="as-primary" onClick={() => submit(action)}>
                    {action === "create"
                      ? "Save credential"
                      : "Confirm replacement"}
                  </button>
                  <button onClick={() => start("")}>Cancel</button>
                </div>
              </fieldset>
            )}
            {error && <p role="alert">{error}</p>}
            {message && <p role="status">{message}</p>}
            <p>
              Only you can use these credentials in this company. Newsconseen
              sends them from the server to this host. Use a trusted endpoint.
            </p>
          </>
        ))}
    </div>
  );
}
