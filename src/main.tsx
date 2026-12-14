import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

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

// Block browser-only shortcuts (Print, Save Page; and Reload in production builds)
window.addEventListener("keydown", (e) => {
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

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
