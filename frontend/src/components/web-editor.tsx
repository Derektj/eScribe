// Web-only fallback for the editor. The mobile app uses a WebView-based
// rich editor (react-native-pell-rich-editor); on web, that WebView is not
// supported, so this component renders a contentEditable div directly.
// The wire-up mirrors RichEditor: initialContentHTML, onChange(html),
// setContentHTML(html), and a limited command surface used by our
// toolbar. Formatting uses document.execCommand which is still what
// Google Docs, GitHub, and every rich-text editor on the web relies on
// today.

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Platform } from "react-native";

import { tableCellDeleteScript } from "@/src/lib/table-cell-delete-script";
import { TAP_BRIDGE_SCRIPT } from "@/src/lib/editor-paginator";

export type WebEditorHandle = {
  setContentHTML: (html: string) => void;
  insertHTML: (html: string) => void;
  command: (cmd: string, value?: string) => void;
  focusContentEditor: () => void;
  // Run an arbitrary JS snippet against the contentEditable surface.
  // Mirrors RichEditor.injectJavascript on native so the editor screen
  // can share selection-formatting helpers across both platforms.
  runScript: (script: string) => void;
};

type Props = {
  initialContentHTML: string;
  onChange: (html: string) => void;
  fontFamily: string;
  fontSize: number;
  bg: string;
  text: string;
  placeholder?: string;
};

// This component is intentionally web-only; guard callers with
// Platform.OS === "web" before rendering.
export const WebEditor = forwardRef<WebEditorHandle, Props>(function WebEditor(
  { initialContentHTML, onChange, fontFamily, fontSize, bg, text, placeholder },
  ref,
) {
  const divRef = useRef<HTMLDivElement | null>(null);

  useImperativeHandle(ref, () => ({
    setContentHTML: (html: string) => {
      if (divRef.current) divRef.current.innerHTML = html || "";
    },
    insertHTML: (html: string) => {
      if (typeof document === "undefined") return;
      // Preserve selection: use execCommand insertHTML if there is a
      // selection, else append at the end.
      const sel = window.getSelection();
      if (sel && sel.rangeCount && divRef.current?.contains(sel.anchorNode ?? null)) {
        document.execCommand("insertHTML", false, html);
      } else if (divRef.current) {
        divRef.current.insertAdjacentHTML("beforeend", html);
      }
      onChange(divRef.current?.innerHTML ?? "");
    },
    command: (cmd: string, value?: string) => {
      if (typeof document === "undefined") return;
      divRef.current?.focus();
      try {
        document.execCommand(cmd, false, value);
      } catch {}
      onChange(divRef.current?.innerHTML ?? "");
    },
    focusContentEditor: () => divRef.current?.focus(),
    runScript: (script: string) => {
      if (typeof window === "undefined") return;
      divRef.current?.focus();
      try {
        // Wrap in an IIFE so top-level `const`/`let` don't leak between
        // successive script calls, and the caller can `return` early
        // without breaking the whole app.
        new Function(`(function(){ ${script} }).call(window);`)();
      } catch {}
      onChange(divRef.current?.innerHTML ?? "");
    },
  }));

  // Set initial HTML once.
  useEffect(() => {
    if (divRef.current && divRef.current.innerHTML !== initialContentHTML) {
      divRef.current.innerHTML = initialContentHTML || "";
    }
    // Install the long-press "delete row / column" affordance for tables.
    // The script guards against double-install with a window flag.
    if (typeof window !== "undefined") {
      try {
        new Function(tableCellDeleteScript)();
      } catch {}
      // eScribe pill tap-to-edit bridge — fires an input event on the
      // editable div when the writer taps a pill, so React can open
      // the eScribe Tools modal in edit mode.
      try {
        new Function(TAP_BRIDGE_SCRIPT)();
      } catch {}
    }
    // Scroll-runway pseudo-element — cross-hatched padding below the
    // editable so the on-screen keyboard can rise without hiding the
    // last line. Installed once; later mounts no-op.
    if (typeof document !== "undefined") {
      const id = "mee-web-editor-scroll-runway";
      if (!document.getElementById(id)) {
        const s = document.createElement("style");
        s.id = id;
        s.textContent = `
          [data-testid="web-editor-surface"] {
            padding-bottom: 55vh !important;
          }
          [data-testid="web-editor-surface"]::after {
            content: "";
            display: block;
            margin: 32px -16px 0;
            padding: 36px 20px;
            min-height: 48vh;
            text-align: center;
            font-family: -apple-system, system-ui, sans-serif;
            font-size: 10px;
            letter-spacing: 2px;
            font-weight: 800;
            color: rgba(0,0,0,0.32);
            background:
              repeating-linear-gradient(
                45deg,
                transparent 0,
                transparent 12px,
                rgba(0,0,0,0.045) 12px,
                rgba(0,0,0,0.045) 13px
              );
            border-top: 1px dashed rgba(0,0,0,0.18);
            pointer-events: none;
            caret-color: transparent;
          }
        `;
        document.head.appendChild(s);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (Platform.OS !== "web") return null;

  // Use React.createElement to bypass RN Web's type restrictions on view
  // props — we need contentEditable and dangerouslySetInnerHTML.
  return React.createElement("div", {
    ref: divRef,
    contentEditable: true,
    suppressContentEditableWarning: true,
    "data-placeholder": placeholder ?? "Start writing…",
    onInput: (e: any) => onChange(e.currentTarget.innerHTML),
    onBlur: (e: any) => onChange(e.currentTarget.innerHTML),
    style: {
      minHeight: 480,
      padding: "12px 16px 60px",
      backgroundColor: bg,
      color: text,
      fontFamily: `"${fontFamily}", -apple-system, Georgia, serif`,
      fontSize: `${fontSize}px`,
      lineHeight: 1.7,
      outline: "none",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
    },
    "data-testid": "web-editor-surface",
  });
});
