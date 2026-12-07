"use client";
import { useCallback, useEffect, useState } from "react";
import Modal from "./Modal";
import { api, ApiError } from "@/lib/api";

type Code = { code: string; uses: number; created: number };
type Overview = { codes: Code[]; users: number; verified_users: number; browser_sessions: number; pages_online: number };

export default function AdminPanel({ token, onClose, onExpired }: { token: string; onClose: () => void; onExpired: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [custom, setCustom] = useState("");
  const [count, setCount] = useState(1);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  const call = useCallback(async <T,>(path: string, opts: { method?: string; body?: unknown } = {}) => {
    try {
      return await api<T>(path, { ...opts, token });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) onExpired();
      throw e;
    }
  }, [token, onExpired]);

  const load = useCallback(async () => {
    try { setData(await call<Overview>("/api/admin/overview")); } catch (e: any) { setErr(e.message); }
  }, [call]);

  useEffect(() => { load(); }, [load]);

  async function act(key: string, fn: () => Promise<unknown>, done: string, needsConfirm = false) {
    setErr(""); setMsg("");
    if (needsConfirm && confirming !== key) { setConfirming(key); return; }
    setConfirming(null);
    try { const r = await fn(); setMsg(typeof r === "string" && r ? r : done); await load(); } catch (e: any) { setErr(e.message || "Something went wrong."); }
  }

  const n = Math.max(0, Math.min(50, Math.floor(count) || 0));
  const btn = "rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-mist hover:bg-white/5 disabled:opacity-40";
  const danger = "rounded-xl border border-red-400/40 px-4 py-2 text-sm font-semibold text-red-200 hover:bg-red-500/10";
  const label = (key: string, text: string) => (confirming === key ? "Click again to confirm" : text);

  return (
    <Modal label="Admin panel" wide onClose={onClose}>
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-display text-2xl font-semibold">Admin panel</h2>
        <button onClick={onClose} className="text-sm text-mist/70 hover:text-white">Close (Ctrl+H)</button>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Accounts", data?.users], ["Verified", data?.verified_users], ["Browser sessions", data?.browser_sessions], ["Pages open", data?.pages_online]].map(([k, v]) => (
          <div key={k as string} className="rounded-xl border border-white/10 bg-white/[.03] px-3 py-2.5">
            <dt className="text-xs text-mist/70">{k}</dt>
            <dd className="font-display text-xl font-semibold">{v ?? "–"}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-7 font-display text-lg font-semibold">Verification codes</h3>
      <div className="mt-3 max-h-56 overflow-y-auto rounded-xl border border-white/10">
        {data && data.codes.length === 0 && <p className="px-4 py-5 text-sm text-mist/70">No codes yet. Generate one below. Nobody can verify until a code exists.</p>}
        {data?.codes.map((c) => (
          <div key={c.code} className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5 last:border-0">
            <span className="font-mono tracking-widest">{c.code}</span>
            <span className="text-xs text-mist/60">{c.uses} {c.uses === 1 ? "use" : "uses"}</span>
            <button onClick={() => act(`del:${c.code}`, () => call(`/api/admin/codes/${encodeURIComponent(c.code)}`, { method: "DELETE" }), "Code deleted.", true)} className="text-sm text-red-300 hover:underline">
              {label(`del:${c.code}`, "Delete")}
            </button>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-mist/60">Deleting a code un-verifies everyone who used it and closes their browser sessions.</p>

      <div className="mt-5 flex flex-wrap gap-2">
        <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Custom code" aria-label="Custom code" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-void/70 px-4 py-2 font-mono uppercase outline-none focus:border-violet-soft" />
        <button className={btn} disabled={!custom.trim()} onClick={() => act("add", async () => { await call("/api/admin/codes", { body: { code: custom } }); setCustom(""); }, "Code added.")}>Add code</button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-mist/80">Count
          <input type="number" min={0} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-20 rounded-xl border border-white/10 bg-void/70 px-3 py-2 outline-none focus:border-violet-soft" />
        </label>
        <button className={btn} disabled={n < 1} onClick={() => act("gen", () => call("/api/admin/codes/generate", { body: { count: n } }), `Generated ${n} random ${n === 1 ? "code" : "codes"}.`)}>Generate random</button>
        <button className={danger} onClick={() => act("reset", () => call("/api/admin/codes/reset", { body: { count: n } }), n ? `Reset. ${n} new random ${n === 1 ? "code" : "codes"} created.` : "All codes deleted.", true)}>
          {label("reset", n ? `Reset all (replace with ${n} new)` : "Reset all (delete everything)")}
        </button>
      </div>

      <h3 className="mt-8 font-display text-lg font-semibold">Pages</h3>
      <p className="mt-1 text-sm text-mist/75">Reloads V2XI for everyone who has it open right now. Running browser sessions stay alive and can be resumed.</p>
      <button className={`${danger} mt-3`} onClick={() => act("refresh", async () => { const r = await call<{ sent: number }>("/api/admin/refresh", { body: {} }); return `Refreshed ${r.sent} open ${r.sent === 1 ? "page" : "pages"}.`; }, "", true)}>
        {label("refresh", "Force refresh all users' pages")}
      </button>

      {msg && <p role="status" className="mt-5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{msg}</p>}
      {err && <p role="alert" className="mt-5 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{err}</p>}
    </Modal>
  );
}
