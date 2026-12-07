"use client";
import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";

export type User = { id: number; username: string; email: string; verified: boolean };

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    if (!getToken()) { setLoading(false); return; }
    api<{ user: User }>("/api/auth/me")
      .then((r) => alive && setUser(r.user))
      .catch((e) => { if (e.status === 401) setToken(null); })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const authenticate = useCallback(async (mode: "login" | "signup", body: Record<string, string>) => {
    const r = await api<{ token: string; user: User }>(`/api/auth/${mode}`, { body, auth: false });
    setToken(r.token);
    setUser(r.user);
  }, []);

  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  const verify = useCallback(async (code: string) => {
    await api("/api/auth/verify", { body: { code } });
    setUser((u) => (u ? { ...u, verified: true } : u));
  }, []);

  return { user, loading, authenticate, logout, verify };
}
