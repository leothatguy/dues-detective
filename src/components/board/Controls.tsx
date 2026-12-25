export function Switch({ on, onChange, label, help, disabled }: { on: boolean; onChange: (next: boolean) => void; label: string; help: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-start gap-3 text-left disabled:opacity-60"
    >
      <span className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-cobalt" : "bg-faint"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span>
        <span className="block text-sm font-medium leading-6">{label}</span>
        <span className="mt-1 block text-[13px] leading-5 text-soft">{help}</span>
      </span>
    </button>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (next: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" aria-label="Period views" className="batch-tabs">
      {items.map((item, i) => (
        <button
          key={item.id} role="tab" id={`tab-${item.id}`} aria-selected={value === item.id}
          aria-controls="batch-panel" tabIndex={value === item.id ? 0 : -1}
          onClick={() => onChange(item.id)}
          onKeyDown={(e) => {
            const keys: Record<string, number> = {
              ArrowRight: (i + 1) % items.length, ArrowLeft: (i + items.length - 1) % items.length,
              Home: 0, End: items.length - 1,
            };
            const next = items[keys[e.key]];
            if (!next) return;
            e.preventDefault();
            onChange(next.id);
            document.getElementById(`tab-${next.id}`)?.focus();
          }}
        >
          {item.label}
          {item.count !== undefined && <span className="num">{item.count}</span>}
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
          className={`filter-pill min-h-8 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${value === item.id ? "border-ink bg-ink text-paper" : "border-rule-strong bg-sheet text-soft hover:text-ink"}`}
        >
          {item.label} <span className="num opacity-70">{item.count}</span>
        </button>
      ))}
    </div>
  );
}
