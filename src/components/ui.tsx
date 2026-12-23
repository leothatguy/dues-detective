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

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-rule bg-sheet ${className}`}>{children}</section>;
}

export function Switch({ on, onChange, label, help, disabled }: { on: boolean; onChange: (next: boolean) => void; label: string; help: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button
        type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors ${on ? "border-pine bg-pine" : "border-rule-strong bg-rule"}`}
      >
        <span className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-sheet shadow-sm transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span>
        <span className="block text-sm font-medium leading-6">{label}</span>
        <span className="block text-xs leading-5 text-soft">{help}</span>
      </span>
    </label>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (next: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-rule">
      {items.map((item) => (
        <button
          key={item.id} role="tab" aria-selected={value === item.id} onClick={() => onChange(item.id)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${value === item.id ? "border-pine text-ink" : "border-transparent text-soft hover:text-ink"}`}
        >
          {item.label}
          {item.count !== undefined && <span className="num ml-1.5 text-xs text-faint">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pills<T extends string>({ value, onChange, items }: { value: T; onChange: (next: T) => void; items: { id: T; label: string; count: number }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.filter((i) => i.count > 0 || i.id === value).map((item) => (
        <button
          key={item.id} onClick={() => onChange(item.id)} aria-pressed={value === item.id}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${value === item.id ? "border-ink bg-ink text-paper" : "border-rule-strong bg-sheet text-soft hover:text-ink"}`}
        >
          {item.label} <span className="num opacity-70">{item.count}</span>
        </button>
      ))}
    </div>
  );
}

export function Mark() {
  return (
    <svg viewBox="0 0 48 48" className="h-7 w-7 text-cobalt" aria-hidden="true">
      <path fill="currentColor" d="M1 4H22L32 14H11V34L1 44ZM1 44H26C53 44 55 4 26 4L36 14C43 20 39 34 26 34H11ZM15 18h10a6 6 0 0 1 0 12H15Z" />
    </svg>
  );
}
