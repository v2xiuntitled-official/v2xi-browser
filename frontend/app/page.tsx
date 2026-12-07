"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import VerifyModal from "@/components/VerifyModal";
import Logo from "@/components/Logo";
import { V2SteamBanner } from "@/components/V2Steam";
import { V2STEAM_URL } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";

const FEATURES = [
  ["Real Chromium, not a mock-up", "Every session runs an actual Chromium browser on our servers. Pages, scripts and search behave the way they do on your own computer."],
  ["Live streaming display", "You see and control the remote browser in real time. Click, type, scroll and paste straight into it."],
  ["Tabs, history and fullscreen", "Open and close tabs, go back, forward, reload, and take the whole thing fullscreen."],
  ["Private by design", "Each session is isolated, locked to your account, and destroyed when you leave or go idle. Nothing is saved."],
  ["Locked away from internal networks", "Remote browsers can't reach private or internal addresses, so a session can only see the public web."],
  ["Nothing to install", "Works in any modern browser tab. No extensions, no downloads."],
];

export default function Home() {
  const { user, loading, logout, verify } = useAuth();
  const router = useRouter();
  const [verifyOpen, setVerifyOpen] = useState(false);

  function startBrowser() {
    if (loading) return;
    if (!user) router.push("/signup");
    else if (!user.verified) setVerifyOpen(true);
    else router.push("/browser");
  }

  return (
    <div className="relative overflow-x-hidden">
      <div className="grid-bg pointer-events-none absolute inset-x-0 top-0 h-[780px] opacity-50 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="pointer-events-none absolute -left-40 top-20 h-[420px] w-[420px] rounded-full bg-violet/25 blur-[120px]" />
      <div className="pointer-events-none absolute right-0 top-40 h-[380px] w-[380px] rounded-full bg-cobalt/20 blur-[120px]" />

      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2 text-sm">
          <a href="#features" className="hidden px-3 py-2 text-mist hover:text-white sm:block">Features</a>
          <a href={V2STEAM_URL} target="_blank" rel="noopener noreferrer" className="hidden px-3 py-2 text-mist hover:text-white sm:block">V2Steam</a>
          {user ? (
            <>
              <button onClick={logout} className="px-3 py-2 text-mist hover:text-white">Sign out</button>
              <button onClick={startBrowser} className="btn-primary rounded-xl px-4 py-2 font-semibold text-white">Open browser</button>
            </>
          ) : (
            <>
              <Link href="/login" className="px-3 py-2 text-mist hover:text-white">Sign in</Link>
              <Link href="/signup" className="btn-primary rounded-xl px-4 py-2 font-semibold text-white">Sign up</Link>
            </>
          )}
        </nav>
      </header>

      <main className="relative mx-auto max-w-6xl px-6">
        <section className="grid items-center gap-12 pb-24 pt-14 md:grid-cols-[1.25fr_1fr] md:pt-24">
          <div className="animate-rise">
            <p className="text-sm text-violet-soft">By The Creator Of Untitled V2</p>
            <h1 className="mt-4 font-display text-5xl font-semibold leading-[1.02] tracking-tight sm:text-7xl">
              A real browser,<br />running in the cloud.
            </h1>
            <p className="mt-6 max-w-lg text-lg text-mist/85">
              V2XI Browser streams a live Chromium window to your tab. Search Google, visit sites, open tabs and work in it as if it were installed on your machine.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button onClick={startBrowser} className="btn-primary rounded-xl px-8 py-4 text-lg font-semibold text-white">Start Browser</button>
              <a href="#features" className="text-mist hover:text-white">See what it can do</a>
            </div>
            <p className="mt-4 text-sm text-mist/60">{user ? `Signed in as ${user.username}.` : "A free account is required to start a session."}</p>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-sm animate-rise [animation-delay:150ms]">
            <div className="absolute inset-0 animate-spinSlow rounded-full bg-[conic-gradient(from_0deg,#8b3dff,#3b6bff,transparent_55%,#8b3dff)] opacity-50 blur-2xl" />
            <div className="absolute inset-6 rounded-[2.5rem] border border-violet-soft/25 bg-black/60 p-6 shadow-[0_0_80px_-10px_rgba(139,61,255,.6)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="V2XI logo" className="h-full w-full rounded-3xl object-contain" />
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 border-t border-white/10 py-20">
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">What you get</h2>
          <dl className="mt-12 grid gap-x-16 gap-y-10 md:grid-cols-2">
            {FEATURES.map(([title, text]) => (
              <div key={title} className="border-l-2 border-violet/60 pl-5">
                <dt className="font-display text-lg font-semibold">{title}</dt>
                <dd className="mt-1.5 max-w-md text-mist/80">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="pb-20"><V2SteamBanner /></div>
      </main>

      <footer className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-mist/70">
          <Logo size={28} />
          <div className="flex gap-6">
            <a href={V2STEAM_URL} target="_blank" rel="noopener noreferrer" className="hover:text-white">V2Steam — free unblocked games</a>
            <Link href="/login" className="hover:text-white">Sign in</Link>
          </div>
          <p>By The Creator Of Untitled V2</p>
        </div>
        <div className="h-8" />
      </footer>
      {verifyOpen && (
        <VerifyModal onClose={() => setVerifyOpen(false)} onSubmit={async (code) => { await verify(code); router.push("/browser"); }} />
      )}
    </div>
  );
}
