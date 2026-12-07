"use client";
import { ReactNode, useEffect } from "react";

export default function Modal({ children, onClose, wide = false, label }: { children: ReactNode; onClose?: () => void; wide?: boolean; label: string }) {
  useEffect(() => {
    if (!onClose) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={label}>
      <div className={`glass relative w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-3xl bg-ink/95 p-7 shadow-[0_0_80px_-20px_rgba(139,61,255,.7)]`}>
        {children}
      </div>
    </div>
  );
}
