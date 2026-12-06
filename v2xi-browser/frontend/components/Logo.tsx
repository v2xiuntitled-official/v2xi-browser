import Link from "next/link";

export default function Logo({ size = 40, withText = true }: { size?: number; withText?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="V2XI Browser home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="V2XI logo" width={size} height={size} className="rounded-xl object-cover" style={{ width: size, height: size }} />
      {withText && <span className="font-display text-xl font-semibold tracking-tight">V2XI <span className="text-violet-soft">Browser</span></span>}
    </Link>
  );
}
