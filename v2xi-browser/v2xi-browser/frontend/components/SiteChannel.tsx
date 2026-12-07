"use client";
import { useEffect } from "react";
import { WS_URL } from "@/lib/api";

/** Listens for an admin "refresh everyone" broadcast and reloads the page. */
export default function SiteChannel() {
  useEffect(() => {
    let ws: WebSocket | null = null;
    let stopped = false;
    let tries = 0;
    let retry: ReturnType<typeof setTimeout>;
    let ping: ReturnType<typeof setInterval>;

    const open = () => {
      ws = new WebSocket(`${WS_URL}/ws/site`);
      ws.onopen = () => {
        tries = 0;
        ping = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send("ping"); }, 25000);
      };
      ws.onmessage = (e) => {
        try { if (JSON.parse(e.data).t === "refresh") window.location.reload(); } catch {}
      };
      ws.onclose = () => {
        clearInterval(ping);
        if (!stopped) retry = setTimeout(open, Math.min(30000, 2000 * 2 ** tries++));
      };
    };
    open();
    return () => { stopped = true; clearTimeout(retry); clearInterval(ping); ws?.close(); };
  }, []);
  return null;
}
