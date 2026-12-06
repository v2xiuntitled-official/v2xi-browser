"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import RemoteBrowser from "@/components/RemoteBrowser";
import { useAuth } from "@/lib/useAuth";

export default function BrowserPage() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return <div className="flex h-screen items-center justify-center text-mist">Checking your account…</div>;
  }
  return <RemoteBrowser username={user.username} onSignOut={() => { logout(); router.replace("/"); }} />;
}
