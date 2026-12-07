"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Logo from "./Logo";
import { V2SteamMini } from "./V2Steam";
import { api, ApiError, WS_URL } from "@/lib/api";

type Tab = { id: number; title: string; url: string; loading: boolean; active: boolean };
type Status = "idle" | "starting" | "connecting" | "live" | "reconnecting" | "ended";
type SessionInfo = { id: string; token: string };

const STATUS_LABEL: Record<Status, string> = {
  idle: "Not connected",
  starting: "Starting browser…",
  connecting: "Connecting…",
  live: "Connected",
  reconnecting: "Reconnecting…",
  ended: "Session ended",
};
const STATUS_DOT: Record<Status, string> = {
  idle: "bg-white/30",
  starting: "bg-amber-400 animate-pulse",
  connecting: "bg-amber-400 animate-pulse",
  live: "bg-emerald-400",
  reconnecting: "bg-amber-400 animate-pulse",
  ended: "bg-red-400",
};

function friendlyReason(r: string): string {
  if (r === "inactivity") return "Your session was closed after a period of inactivity.";
  if (r === "disconnected") return "Your session was closed because you were disconnected for too long.";
  if (r === "maximum session length reached") return "Your session reached its maximum length.";
  if (r === "ended by you") return "Session ended.";
  return `Session ended: ${r}.`;
}

function Ico({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-mist transition hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent">
      {children}
    </button>
  );
}

export default function RemoteBrowser({ username, onSignOut }: { username: string; onSignOut: () => void }) {
  const [status, setStatus] = useState<Status>("idle");
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [address, setAddress] = useState("");
  const [startUrl, setStartUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [endReason, setEndReason] = useState("");
  const [resumable, setResumable] = useState<SessionInfo | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const shellRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sess = useRef<SessionInfo | null>(null);
  const attempts = useRef(0);
  const intentional = useRef(false);
  const frameSeq = useRef(0);
  const lastMove = useRef(0);
  const addrFocused = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectRef = useRef<(info: SessionInfo) => void>(() => {});
  const touch = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const active = tabs.find((t) => t.active);
  const live = status === "live";

  const send = useCallback((o: object) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(o));
  }, []);

  const stageSize = () => {
    const r = stageRef.current?.getBoundingClientRect();
    return { w: Math.round(r?.width || 1280), h: Math.round(r?.height || 720) };
  };

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((n) => (n === msg ? "" : n)), 5000);
  }, []);

  const endSession = useCallback((reason: string) => {
    sess.current = null;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    intentional.current = true;
    wsRef.current?.close();
    wsRef.current = null;
    setTabs([]);
    setEndReason(reason);
    setStatus("ended");
  }, []);

  const connect = useCallback((info: SessionInfo) => {
    sess.current = info;
    intentional.current = false;
    const ws = new WebSocket(`${WS_URL}/ws/${info.id}?token=${encodeURIComponent(info.token)}`);
    ws.binaryType = "blob";
    wsRef.current = ws;

    ws.onopen = () => {
      attempts.current = 0;
      const s = stageSize();
      ws.send(JSON.stringify({ t: "resize", w: s.w, h: s.h }));
    };

    ws.onmessage = async (ev) => {
      if (typeof ev.data === "string") {
        let m: any;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === "state") {
          setTabs(m.tabs);
          setStatus("live");
          const a = (m.tabs as Tab[]).find((t) => t.active);
          if (a && !addrFocused.current) setAddress(a.url === "about:blank" ? "" : a.url);
        } else if (m.t === "error") {
          flash(m.message);
        } else if (m.t === "closed") {
          endSession(friendlyReason(m.reason || "ended"));
        }
        return;
      }
      const seq = ++frameSeq.current;
      try {
        const bmp = await createImageBitmap(ev.data as Blob);
        if (seq !== frameSeq.current) { bmp.close(); return; }
        const c = canvasRef.current;
        if (c) {
          if (c.width !== bmp.width || c.height !== bmp.height) { c.width = bmp.width; c.height = bmp.height; }
          c.getContext("2d")?.drawImage(bmp, 0, 0);
        }
        bmp.close();
      } catch { /* undecodable frame: skip */ }
    };

    ws.onclose = (ev) => {
      if (wsRef.current !== ws || intentional.current || !sess.current) return;
      if (ev.code === 4000) return endSession("This session was opened in another window.");
      if (ev.code === 4401 || ev.code === 4403) return endSession("This session no longer exists.");
      if (attempts.current >= 6) return endSession("Connection lost. Start a new session to continue.");
      setStatus("reconnecting");
      const delay = Math.min(1000 * 2 ** attempts.current, 8000);
      attempts.current += 1;
      retryTimer.current = setTimeout(() => sess.current && connectRef.current(sess.current), delay);
    };
  }, [endSession, flash]);
  connectRef.current = connect;

  // resume offer + cleanup
  useEffect(() => {
    api<{ session: SessionInfo | null }>("/api/sessions/mine").then((r) => setResumable(r.session)).catch(() => {});
    return () => {
      intentional.current = true;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      wsRef.current?.close();
    };
  }, []);

  // keep-alive so proxies don't drop an idle socket (does not count as user activity)
  useEffect(() => {
    if (!live) return;
    const i = setInterval(() => send({ t: "ping" }), 20000);
    return () => clearInterval(i);
  }, [live, send]);

  // follow stage size
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { const s = stageSize(); send({ t: "resize", w: s.w, h: s.h }); }, 350);
    });
    ro.observe(el);
    return () => { clearTimeout(timer); ro.disconnect(); };
  }, [send]);

  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  const pos = useCallback((e: { clientX: number; clientY: number }) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  }, []);

  // wheel needs a non-passive listener to stop the page scrolling
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const h = (e: WheelEvent) => { e.preventDefault(); send({ t: "wheel", ...pos(e), dx: e.deltaX, dy: e.deltaY }); };
    c.addEventListener("wheel", h, { passive: false });
    return () => c.removeEventListener("wheel", h);
  }, [send, pos]);

  // paste
  useEffect(() => {
    const h = (e: ClipboardEvent) => {
      if (document.activeElement !== canvasRef.current) return;
      e.preventDefault();
      const text = e.clipboardData?.getData("text");
      if (text) send({ t: "text", text });
    };
    window.addEventListener("paste", h);
    return () => window.removeEventListener("paste", h);
  }, [send]);

  async function start(resume: boolean) {
    setNotice("");
    setEndReason("");
    setStatus("starting");
    try {
      let info = resume ? resumable : null;
      if (!info) {
        const s = stageSize();
        info = await api<SessionInfo>("/api/sessions", { body: { start_url: startUrl.trim() || null, width: s.w, height: s.h } });
      }
      setResumable(null);
      setStatus("connecting");
      connect(info!);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return onSignOut();
      setNotice(e instanceof Error ? e.message : "Couldn't start the browser.");
      setStatus("idle");
    }
  }

  async function stop() {
    const info = sess.current;
    endSession("Session ended.");
    if (info) api(`/api/sessions/${info.id}`, { method: "DELETE" }).catch(() => {});
  }

  function submitAddress(e: FormEvent) {
    e.preventDefault();
    if (!address.trim()) return;
    send({ t: "nav", url: address });
    (document.activeElement as HTMLElement | null)?.blur();
    canvasRef.current?.focus();
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else shellRef.current?.requestFullscreen?.().catch(() => flash("Fullscreen isn't available in this browser."));
  };

  const btnName = (b: number) => (b === 1 ? "middle" : b === 2 ? "right" : "left");
  const showOverlay = status === "idle" || status === "ended";
  const busy = status === "starting" || status === "connecting";

  return (
    <div ref={shellRef} className="flex h-screen flex-col bg-void">
      {/* tab strip */}
      <div className="flex items-end gap-1 border-b border-white/10 bg-ink px-2 pt-2">
        <div className="mr-2 hidden items-center pb-1.5 md:flex"><Logo size={26} withText={false} /></div>
        <div className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto" role="tablist">
          {tabs.map((t) => (
            <div key={t.id} role="tab" aria-selected={t.active}
              className={`group flex h-9 min-w-[7rem] max-w-[14rem] flex-1 items-center gap-2 rounded-t-lg px-3 text-sm transition ${t.active ? "bg-panel text-white" : "text-mist/70 hover:bg-white/5"}`}>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => send({ t: "switch_tab", id: t.id })}>{t.title}</button>
              <button aria-label={`Close ${t.title}`} onClick={() => send({ t: "close_tab", id: t.id })} className="rounded p-0.5 opacity-60 hover:bg-white/15 hover:opacity-100">
                <Ico d="M6 6l12 12M18 6L6 18" className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <button aria-label="New tab" title="New tab" disabled={!live} onClick={() => send({ t: "new_tab" })} className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-mist hover:bg-white/10 disabled:opacity-30">
            <Ico d="M12 5v14M5 12h14" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* toolbar */}
      <div className="flex items-center gap-1 border-b border-white/10 bg-panel px-2 py-1.5">
        <IconBtn label="Back" disabled={!live} onClick={() => send({ t: "back" })}><Ico d="M15 5l-7 7 7 7" /></IconBtn>
        <IconBtn label="Forward" disabled={!live} onClick={() => send({ t: "forward" })}><Ico d="M9 5l7 7-7 7" /></IconBtn>
        <IconBtn label="Reload" disabled={!live} onClick={() => send({ t: "reload" })}>
          <Ico d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7" className={`h-5 w-5 ${active?.loading ? "animate-spin" : ""}`} />
        </IconBtn>
        <form onSubmit={submitAddress} className="mx-1 min-w-0 flex-1">
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onFocus={(e) => { addrFocused.current = true; e.target.select(); }}
            onBlur={() => { addrFocused.current = false; if (active) setAddress(active.url === "about:blank" ? "" : active.url); }}
            disabled={!live}
            placeholder="Search Google or enter a web address"
            aria-label="Address bar"
            spellCheck={false}
            autoComplete="off"
            className="w-full rounded-full border border-white/10 bg-void/80 px-4 py-2 text-sm text-white placeholder-white/30 outline-none transition focus:border-violet-soft disabled:opacity-50"
          />
        </form>
        <div className="mr-1 hidden items-center gap-2 rounded-full bg-white/5 px-3 py-1.5 text-xs text-mist sm:flex" role="status">
          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
          {STATUS_LABEL[status]}
        </div>
        <IconBtn label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen}>
          <Ico d={fullscreen ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
        </IconBtn>
        {live && <IconBtn label="End session" onClick={stop}><Ico d="M18.4 5.6a9 9 0 11-12.8 0M12 3v9" /></IconBtn>}
        <button onClick={onSignOut} title="Sign out" className="ml-1 hidden rounded-lg px-2.5 py-1.5 text-xs text-mist hover:bg-white/10 hover:text-white md:block">{username} · Sign out</button>
      </div>

      {/* remote display */}
      <div ref={stageRef} className="relative min-h-0 flex-1 bg-black">
        {(active?.loading || busy) && (
          <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-white/5">
            <div className="h-full w-1/3 animate-slide bg-gradient-to-r from-violet to-cobalt" />
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            tabIndex={0}
            aria-label="Remote browser display"
            className="max-h-full max-w-full cursor-default bg-black outline-none"
            style={{ touchAction: "none" }}
            onContextMenu={(e) => e.preventDefault()}
            onMouseMove={(e) => {
              const now = performance.now();
              if (now - lastMove.current < 30) return;
              lastMove.current = now;
              send({ t: "mouse", a: "move", ...pos(e) });
            }}
            onMouseDown={(e) => { e.preventDefault(); canvasRef.current?.focus(); send({ t: "mouse", a: "down", b: btnName(e.button), ...pos(e) }); }}
            onMouseUp={(e) => send({ t: "mouse", a: "up", b: btnName(e.button), ...pos(e) })}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") return; // paste event handles it
              e.preventDefault();
              send({ t: "key", key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey });
            }}
            onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY, moved: false }; }}
            onTouchMove={(e) => {
              const t = e.touches[0], s = touch.current;
              if (!s) return;
              const dx = s.x - t.clientX, dy = s.y - t.clientY;
              if (Math.abs(dx) + Math.abs(dy) > 6) s.moved = true;
              send({ t: "wheel", ...pos(t), dx, dy });
              s.x = t.clientX; s.y = t.clientY;
            }}
            onTouchEnd={(e) => {
              const s = touch.current; touch.current = null;
              if (s && !s.moved) {
                const p = pos({ clientX: s.x, clientY: s.y });
                send({ t: "mouse", a: "down", b: "left", ...p });
                send({ t: "mouse", a: "up", b: "left", ...p });
              }
              e.preventDefault();
            }}
          />
        </div>

        {status === "reconnecting" && (
          <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-amber-300/30 bg-black/80 px-4 py-2 text-sm text-amber-200">
            Connection dropped. Reconnecting…
          </div>
        )}
        {notice && !showOverlay && (
          <div role="alert" className="absolute bottom-4 left-1/2 z-20 max-w-[90%] -translate-x-1/2 rounded-xl border border-red-300/30 bg-black/85 px-4 py-2 text-sm text-red-200">{notice}</div>
        )}

        {busy && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-void/90">
            <div className="relative h-20 w-20">
              <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-violet-soft border-r-cobalt" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" className="absolute inset-3 h-14 w-14 rounded-xl" />
            </div>
            <p className="text-mist">{STATUS_LABEL[status]}</p>
          </div>
        )}

        {showOverlay && (
          <div className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto bg-void p-5">
            <div className="grid-bg absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
            <div className="glass relative w-full max-w-lg rounded-3xl p-7">
              <Logo size={40} />
              <h2 className="mt-6 font-display text-2xl font-semibold">{status === "ended" ? "Session ended" : "Start a remote browser"}</h2>
              <p className="mt-1.5 text-sm text-mist/80">
                {status === "ended" && endReason ? endReason : "You get a private Chromium browser. It's destroyed when you end the session or go idle."}
              </p>
              {notice && <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{notice}</p>}
              <form onSubmit={(e) => { e.preventDefault(); start(false); }} className="mt-5 space-y-3">
                <label className="block text-sm">Start page (optional)
                  <input value={startUrl} onChange={(e) => setStartUrl(e.target.value)} placeholder="google.com or a search" className="mt-1.5 w-full rounded-xl border border-white/10 bg-void/70 px-4 py-3 text-white placeholder-white/30 outline-none focus:border-violet-soft" />
                </label>
                <button className="btn-primary w-full rounded-xl py-3 font-semibold text-white">Start session</button>
                {resumable && (
                  <button type="button" onClick={() => start(true)} className="w-full rounded-xl border border-violet-soft/40 py-3 font-semibold text-violet-soft hover:bg-violet/10">Resume your running session</button>
                )}
              </form>
              <div className="mt-6"><V2SteamMini /></div>
            </div>
          </div>
        )}
      </div>

      {/* bottom bar: ads and the watermark live here, never over the remote display */}
      <div className="flex h-9 shrink-0 items-center border-t border-white/10 bg-ink px-3">
        <V2SteamMini compact />
      </div>
    </div>
  );
}
