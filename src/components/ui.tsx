import type { ButtonHTMLAttributes, ReactNode } from "react";
import { TONE, type Tone } from "../lib/labels";

export function Chip({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE[tone]}`}>
      {children}
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "quiet" | "ghost" | "danger"; size?: "sm" | "md" };
export function Button({ kind = "quiet", size = "md", className = "", ...rest }: ButtonProps) {
  const kinds = {
    primary: "bg-pine text-paper hover:bg-pine-mid border-pine",
    quiet: "bg-sheet text-ink hover:bg-paper border-rule-strong",
    ghost: "bg-transparent text-soft hover:text-ink hover:bg-ink/5 border-transparent",
    danger: "bg-sheet text-brick hover:bg-brick-soft border-brick/30",
  };
  const sizes = { sm: "px-2.5 py-1 text-xs", md: "px-3.5 py-2 text-sm" };
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 ${kinds[kind]} ${sizes[size]} ${className}`}
    />
  );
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
    <svg viewBox="0 0 64 64" className="h-7 w-7" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#123f37" />
      <circle cx="27" cy="27" r="13" fill="none" stroke="#f5f1e8" strokeWidth="5" />
      <path d="M37 37l13 13" stroke="#e7a93a" strokeWidth="6" strokeLinecap="round" />
      <path d="M21 27.5l4.5 4.5 8-9" fill="none" stroke="#e7a93a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
