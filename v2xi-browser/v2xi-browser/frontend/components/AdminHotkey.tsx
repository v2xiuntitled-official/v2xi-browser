"use client";
import { FormEvent, useEffect, useState } from "react";
import Modal from "./Modal";
import AdminPanel from "./AdminPanel";
import { api } from "@/lib/api";

type View = "closed" | "password" | "panel";

export default function AdminHotkey() {
  const [view, setView] = useState<View>("closed");
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // capture phase + stopPropagation so Ctrl+H is never forwarded to the remote browser
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        e.stopPropagation();
        setError("");
        setView((v) => (v !== "closed" ? "closed" : token ? "panel" : "password"));
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [token]);

  async function login(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string }>("/api/admin/login", { body: { password }, auth: false });
      setToken(r.token);
      setPassword("");
      setView("panel");
    } catch (err: any) {
      setError(err.message || "Couldn't sign in.");
    }
    setBusy(false);
  }

  if (view === "closed") return null;
  if (view === "panel" && token) {
    return <AdminPanel token={token} onClose={() => setView("closed")} onExpired={() => { setToken(null); setView("password"); }} />;
  }
  return (
    <Modal label="Admin password" onClose={() => setView("closed")}>
      <h2 className="font-display text-2xl font-semibold">Admin access</h2>
      <p className="mt-1.5 text-sm text-mist/80">Enter the admin password.</p>
      <form onSubmit={login} className="mt-5 space-y-4">
        <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Admin password" autoComplete="off"
          className="w-full rounded-xl border border-white/10 bg-void/70 px-4 py-3 text-white outline-none focus:border-violet-soft" />
        {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
        <button disabled={busy || !password} className="btn-primary w-full rounded-xl py-3 font-semibold text-white">{busy ? "Checking…" : "Open admin panel"}</button>
      </form>
    </Modal>
  );
}
