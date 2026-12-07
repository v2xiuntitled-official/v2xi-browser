import { V2STEAM_URL } from "@/lib/api";

function Pad({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 40" className={className} fill="none" aria-hidden="true">
      <path d="M14 4h36c6 0 10 5 11 12l2 14c1 5-2 8-6 8-3 0-5-2-7-5l-3-5H17l-3 5c-2 3-4 5-7 5-4 0-7-3-6-8l2-14C3 9 8 4 14 4Z" fill="currentColor" fillOpacity=".14" stroke="currentColor" strokeWidth="2" />
      <path d="M17 15v8M13 19h8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="43" cy="16" r="2.4" fill="currentColor" />
      <circle cx="49" cy="21" r="2.4" fill="currentColor" />
      <circle cx="37" cy="21" r="2.4" fill="currentColor" fillOpacity=".5" />
    </svg>
  );
}

/** Big homepage banner. */
export function V2SteamBanner() {
  return (
    <section aria-label="V2Steam promotion" className="relative overflow-hidden rounded-3xl border border-violet-soft/25 bg-gradient-to-br from-[#1b0f3d] via-[#150f35] to-[#0c1740] p-8 sm:p-12">
      <div className="grid-bg absolute inset-0 opacity-60" />
      <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-violet/30 blur-3xl" />
      <div className="absolute -bottom-24 left-1/3 h-60 w-60 rounded-full bg-cobalt/25 blur-3xl" />
      <Pad className="absolute -right-6 bottom-2 h-40 w-64 rotate-[-12deg] text-violet-soft/35 sm:h-52 sm:w-80" />
      <div className="relative max-w-xl">
        <p className="font-display text-2xl font-semibold leading-snug sm:text-3xl">
          Want Free Games that are safe, unblocked, and Run through your Browser?
        </p>
        <p className="mt-2 font-display text-2xl font-semibold text-violet-soft sm:text-3xl">Go to V2Steam!</p>
        <a href={V2STEAM_URL} target="_blank" rel="noopener noreferrer" className="btn-primary mt-7 inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold text-white">
          Visit V2Steam
        </a>
      </div>
    </section>
  );
}

/** Small dashboard ad (lives outside the remote screen). */
export function V2SteamMini({ compact = false }: { compact?: boolean }) {
  return (
    <a href={V2STEAM_URL} target="_blank" rel="noopener noreferrer" className={`group flex items-center gap-3 rounded-xl border border-violet-soft/25 bg-gradient-to-r from-violet/15 to-cobalt/15 transition hover:border-violet-soft/60 ${compact ? "px-3 py-1" : "px-4 py-3"}`}>
      <Pad className={`${compact ? "h-4 w-6" : "h-6 w-10"} shrink-0 text-violet-soft`} />
      <span className={`${compact ? "text-xs" : "text-sm"} text-mist`}>
        Free, safe, unblocked games in your browser — <span className="font-semibold text-white group-hover:underline">V2Steam</span>
      </span>
    </a>
  );
}
