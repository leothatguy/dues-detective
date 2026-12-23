import type { ButtonHTMLAttributes, ReactNode } from "react";
import { TONE, type Tone } from "../lib/labels";

export function Chip({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>
      {children}
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md" };
export function Button({ kind = "quiet", size = "md", className = "", ...rest }: ButtonProps) {
  return <button className={`control control-${kind} control-${size} ${className}`} {...rest} />;
}

export function Mark() {
  return (
    <svg viewBox="0 0 48 48" className="h-7 w-7 text-cobalt" aria-hidden="true">
      <path fill="currentColor" d="M1 4H22L32 14H11V34L1 44ZM1 44H26C53 44 55 4 26 4L36 14C43 20 39 34 26 34H11ZM15 18h10a6 6 0 0 1 0 12H15Z" />
    </svg>
  );
}
