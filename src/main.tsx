import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { isDesktopRuntime, toggleDesktopFullscreen } from "./lib/platform";

if (isDesktopRuntime()) {
  // Native desktop hardening: disable browser context menu outside editable fields
  document.addEventListener("contextmenu", (e) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }
    e.preventDefault();
  });

  // Global desktop shortcuts & browser-only shortcut blocking
  window.addEventListener("keydown", (e) => {
    if (
      e.key === "F11" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.shiftKey
    ) {
      e.preventDefault();
      if (!e.repeat) {
        void toggleDesktopFullscreen().catch(() => {});
      }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && (key === "p" || key === "s")) {
      e.preventDefault();
      return;
    }
    if (import.meta.env.PROD && (e.key === "F5" || (mod && key === "r"))) {
      e.preventDefault();
    }
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
