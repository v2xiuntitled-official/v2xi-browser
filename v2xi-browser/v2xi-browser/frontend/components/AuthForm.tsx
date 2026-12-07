"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import Logo from "./Logo";
import { useAuth } from "@/lib/useAuth";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const { authenticate } = useAuth();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await authenticate(mode, signup ? { username, email, password } : { email, password });
      router.push("/browser");
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
      setBusy(false);
    }
  }

  const field = "w-full rounded-xl border border-white/10 bg-void/70 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-violet-soft";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-5">
      <div className="grid-bg absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="absolute left-1/2 top-1/4 h-96 w-96 -translate-x-1/2 rounded-full bg-violet/20 blur-3xl" />
      <form onSubmit={submit} className="glass relative w-full max-w-md rounded-3xl p-8">
        <Logo size={44} />
        <h1 className="mt-8 font-display text-3xl font-semibold">{signup ? "Create your account" : "Welcome back"}</h1>
        <p className="mt-2 text-sm text-mist/80">{signup ? "Sign up to open a private remote browser." : "Sign in to open your remote browser."}</p>

        <div className="mt-7 space-y-4">
          {signup && (
            <label className="block text-sm">Username
              <input className={`${field} mt-1.5`} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="v2xi_user" autoComplete="username" required minLength={3} maxLength={24} />
            </label>
          )}
          <label className="block text-sm">Email
            <input className={`${field} mt-1.5`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
          </label>
          <label className="block text-sm">Password
            <input className={`${field} mt-1.5`} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={signup ? "new-password" : "current-password"} required minLength={8} />
          </label>
        </div>

        {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}

        <button disabled={busy} className="btn-primary mt-6 w-full rounded-xl py-3 font-semibold text-white">
          {busy ? "Please wait…" : signup ? "Sign up" : "Sign in"}
        </button>

        <p className="mt-6 text-center text-sm text-mist/80">
          {signup ? "Already have an account? " : "New to V2XI? "}
          <Link href={signup ? "/login" : "/signup"} className="font-semibold text-violet-soft hover:underline">{signup ? "Sign in" : "Create an account"}</Link>
        </p>
      </form>
    </main>
  );
}
