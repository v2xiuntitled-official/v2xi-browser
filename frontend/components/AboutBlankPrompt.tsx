"use client";
import { useEffect, useState } from "react";
import Modal from "./Modal";

const MATH_URL = "https://bit.ly/MathLearning-V2";
const FLAG = "v2xi_ab_prompt";

export default function AboutBlankPrompt() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (window.self !== window.top) return; // already inside an about:blank wrapper
    try { if (sessionStorage.getItem(FLAG)) return; } catch {}
    setOpen(true);
  }, []);

  function dismiss() {
    try { sessionStorage.setItem(FLAG, "1"); } catch {}
    setOpen(false);
  }

  function openBlank() {
    const w = window.open("about:blank", "_blank");
    if (!w) { setError("Your browser blocked the new tab. Allow pop-ups for this site, then try again."); return; }
    const d = w.document;
    d.open();
    d.write('<!doctype html><html><head><meta charset="utf-8"><title>V2XI Browser</title><style>html,body{margin:0;height:100%;background:#050408}iframe{border:0;width:100%;height:100%}</style></head><body></body></html>');
    d.close();
    const f = d.createElement("iframe");
    f.src = window.location.href;
    f.setAttribute("allow", "fullscreen; clipboard-read; clipboard-write");
    f.setAttribute("allowfullscreen", "true");
    d.body.appendChild(f);
    dismiss();
  }

  if (!open) return null;
  return (
    <Modal label="Open in about:blank">
      <h2 className="font-display text-2xl font-semibold">Open V2XI in an about:blank tab?</h2>
      <p className="mt-2 text-sm text-mist/85">
        Recommended. V2XI will run inside a blank tab, so the address bar shows <span className="font-mono text-white">about:blank</span> instead of this site&rsquo;s address.
      </p>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[.03] p-4">
        <p className="text-sm font-semibold">Recommendations</p>
        <ul className="mt-2 space-y-2 text-sm text-mist/85">
          <li>Open V2XI in about:blank (button below).</li>
          <li>
            Also visit{" "}
            <a href={MATH_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-violet-soft underline underline-offset-2">{MATH_URL}</a>
          </li>
        </ul>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button onClick={openBlank} className="btn-primary flex-1 rounded-xl py-3 font-semibold text-white">Yes, open in about:blank</button>
        <button onClick={dismiss} className="flex-1 rounded-xl border border-white/15 py-3 font-semibold text-mist hover:bg-white/5">No thanks</button>
      </div>
    </Modal>
  );
}
