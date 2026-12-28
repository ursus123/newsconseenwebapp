import { useWorkspace, RecentWork } from "@/workspace/WorkspaceCore";
/**
 * IdjwiDockedPanel — global summonable Idjwi panel
 *
 * Renders CopilotChat in a slide-in drawer so any page can ask Idjwi about
 * whatever is on screen without navigating away. Mounted once in Layout.jsx.
 *
 * Invoked:
 *   window.dispatchEvent(new CustomEvent("open-idjwi-panel", {
 *     detail: { initialMessage: "...", context: { entity_type, entity_id, entity_label } }
 *   }))
 */

import React, { useState, useEffect, useCallback } from "react";
import ReactDOM from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { X, Sparkles, ExternalLink } from "lucide-react";
import CopilotChat from "@/components/copilot/copilotchat";

export default function IdjwiDockedPanel({ currentUser }) {
  const workspace = useWorkspace();
  const [localOpen, setLocalOpen] = useState(false);
  const open = workspace?.panel ?? localOpen,
    setOpen = workspace?.setPanel || setLocalOpen;
  const context = workspace?.pin || workspace?.active;
  const [wide, setWide] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [detached, setDetached] = useState(false);
  const [initialMessage, setInitialMessage] = useState("");
  const [panelContext, setPanelContext] = useState(null);
  const [nonce, setNonce] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const navigate = useNavigate();
  const coordinatedGraphWorkspace =
    panelContext?.page === "CompanyGraphHome" && viewportWidth >= 1024;
  const closePanel = useCallback(() => {
    setInitialMessage("");
    setPanelContext(null);
    setOpen(false);
  }, [setOpen]);

  // Open via global event
  useEffect(() => {
    function onOpen(e) {
      setDetached(false);
      setInitialMessage(e.detail?.initialMessage || "");
      setPanelContext(e.detail?.context || null);
      setNonce((n) => n + 1);
      setOpen(true);
    }
    window.addEventListener("open-idjwi-panel", onOpen);
    return () => window.removeEventListener("open-idjwi-panel", onOpen);
  }, []);

  useEffect(() => {
    const updateViewport = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  useEffect(() => {
    setPanelContext(null);
    setInitialMessage("");
    setDetached(false);
  }, [workspace?.page]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (e.key === "Escape") closePanel();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, closePanel]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("idjwi-workspace-state", {
        detail: {
          open,
          coordinated: open && coordinatedGraphWorkspace,
          width:
            open && coordinatedGraphWorkspace
              ? Math.min(480, Math.max(360, viewportWidth * 0.36))
              : 0,
        },
      }),
    );
    return () => {
      if (open)
        window.dispatchEvent(
          new CustomEvent("idjwi-workspace-state", {
            detail: { open: false, coordinated: false, width: 0 },
          }),
        );
    };
  }, [open, coordinatedGraphWorkspace, viewportWidth]);

  const panel = (
    <AnimatePresence>
      {open && (
        <>
          {!coordinatedGraphWorkspace && (
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-[199] bg-black/20 backdrop-blur-[1px] lg:hidden"
              onClick={closePanel}
            />
          )}
          <motion.div
            key="panel"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
            className="fixed right-0 top-0 h-full z-[200] bg-white shadow-2xl flex flex-col border-l border-slate-200"
            style={{ width: wide ? "min(780px, 100vw)" : "min(480px, 100vw)" }}
            role="dialog"
            aria-label="Idjwi Chat"
          >
            {/* Header */}
            <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-800">Idjwi Chat</p>
                  {panelContext?.entity_label && (
                    <p className="text-[11px] text-slate-400 truncate max-w-[280px]">
                      About: {panelContext.entity_label}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => {
                    navigate(createPageUrl("idjwi"));
                    closePanel();
                  }}
                  title="Open full Idjwi"
                  className="flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={closePanel}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {workspace && (
              <div className="border-b bg-slate-50 p-3 text-xs text-slate-700 max-h-[36vh] overflow-auto">
                <div className="mb-2 font-semibold break-words">
                  {detached
                    ? "General conversation"
                    : [
                        context?.page,
                        context?.tab,
                        context?.component,
                        context?.label,
                      ]
                        .filter(Boolean)
                        .join(" / ")}
                </div>
                {!detached && context?.evidence && (
                  <p className="mb-2">{context.evidence}</p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-teal-800">
                  {!detached && (
                    <button
                      onClick={() =>
                        workspace.setPin(
                          workspace.pin ? null : workspace.active,
                        )
                      }
                    >
                      {workspace.pin ? "Follow page" : "Pin context"}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setDetached(!detached);
                      workspace.setPin(null);
                      setPanelContext(null);
                    }}
                  >
                    {detached ? "Use page" : "Remove context"}
                  </button>
                  <button onClick={() => setWide(!wide)}>
                    {wide ? "Compact" : "Expand"}
                  </button>
                  <button onClick={() => setShowRecent(!showRecent)}>
                    Recent work
                  </button>
                  {!detached && (
                    <button
                      onClick={() =>
                        workspace.setPrompt("What should I do next?")
                      }
                    >
                      Suggest next step
                    </button>
                  )}
                  {!detached && (
                    <button
                      onClick={() => workspace.setPrompt("Where did I stop?")}
                    >
                      Resume question
                    </button>
                  )}
                  {window.__openQuickAdd && (
                    <button
                      onClick={() => {
                        closePanel();
                        window.__openQuickAdd();
                      }}
                    >
                      Add a record
                    </button>
                  )}
                  {!detached && workspace.page === "ETL" && !workspace.pin && (
                    <>
                      <button
                        onClick={() => {
                          closePanel();
                          window.dispatchEvent(
                            new CustomEvent("workspace-etl", {
                              detail: "guide",
                            }),
                          );
                        }}
                      >
                        Show connections
                      </button>
                      {context?.kind === "snapshot" && (
                        <button onClick={() => {
                          workspace.setPending({page:"ETL",kind:"snapshot",resourceId:context.resourceId});
                          closePanel();
                        }}>Open saved snapshot</button>
                      )}
                      {context?.kind === "snapshot" && (
                        <button
                          onClick={() => {
                            closePanel();
                            window.dispatchEvent(
                              new CustomEvent("workspace-etl", {
                                detail: "draft",
                              }),
                            );
                          }}
                        >
                          Propose transformation
                        </button>
                      )}
                    </>
                  )}
                </div>
                {showRecent && <RecentWork />}
              </div>
            )}
            {/* Body */}
            <div className="flex-1 min-h-0">
              <CopilotChat
                key={nonce}
                currentUser={currentUser}
                className="h-full"
                initialMessage={initialMessage}
                pageContext={detached ? { detached: true } : panelContext}
                autoSend={!!initialMessage}
              />
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  return ReactDOM.createPortal(panel, document.body);
}
