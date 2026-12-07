"use client";
import { FormEvent, useState } from "react";
import Modal from "./Modal";

const EMAIL = "v2xi.untitled@gmail.com";

export default function VerifyModal({ onSubmit, onClose, onSignOut }: { onSubmit: (code: string) => Promise<void>; onClose?: () => void; onSignOut?: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSubmit(code);
    } catch (err: any) {
      setError(err.message || "Couldn't verify that code.");
      setBusy(false);
    }
  }

  return (
    <Modal label="Verification code" onClose={onClose}>
      <h2 className="font-display text-2xl font-semibold">Enter your verification code</h2>
      <p className="mt-2 text-sm text-mist/85">
        To use the browser you need a verification code. Get one by emailing{" "}
        <a href={`mailto:${EMAIL}?subject=V2XI%20verification%20code`} className="font-semibold text-violet-soft underline underline-offset-2">{EMAIL}</a>.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="XXXX-XXXX"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          aria-label="Verification code"
          className="w-full rounded-xl border border-white/10 bg-void/70 px-4 py-3 text-center font-mono text-lg tracking-widest text-white placeholder-white/25 outline-none focus:border-violet-soft"
        />
        {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
        <button disabled={busy || !code.trim()} className="btn-primary w-full rounded-xl py-3 font-semibold text-white">{busy ? "Checking…" : "Verify"}</button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        {onClose && <button onClick={onClose} className="text-mist/70 hover:text-white">Cancel</button>}
        {onSignOut && <button onClick={onSignOut} className="text-mist/70 hover:text-white">Sign out</button>}
      </div>
    </Modal>
  );
}
