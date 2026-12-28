export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-md border border-[var(--nx-mist)] px-3 py-3">
      <span>
        <span className="block text-sm font-medium text-[var(--nx-ink)]">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-[var(--nx-muted)]">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-[var(--nx-accent)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
