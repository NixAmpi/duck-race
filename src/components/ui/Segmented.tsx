import { useId, useRef, type KeyboardEvent } from 'react';

interface Option<T extends string> {
  value: T;
  label: string;
  /** Second line, kept short. */
  hint?: string;
}

interface Props<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** Extra text under the control describing the current choice. */
  description?: string;
}

/** A radio group drawn as a segmented control. Arrow keys move the choice. */
export function Segmented<T extends string>({ label, value, options, onChange, description }: Props<T>) {
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + step + options.length) % options.length];
    onChange(next.value);
    group.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  };

  return (
    <div>
      <p id={`${id}-label`} className="label mb-1.5">
        {label}
      </p>
      <div
        ref={group}
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        onKeyDown={onKeyDown}
        className="grid gap-1 rounded-xl bg-mist p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              data-value={o.value}
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(o.value)}
              className={`min-h-[44px] min-w-0 rounded-lg px-1 text-[13px] font-bold leading-tight transition duration-base ease-out ${
                active ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <span className="block truncate">{o.label}</span>
              {o.hint && <span className="block truncate text-[11px] font-semibold tabular-nums opacity-70">{o.hint}</span>}
            </button>
          );
        })}
      </div>
      {description && (
        <p id={`${id}-desc`} className="mt-1.5 text-xs text-ink-soft">
          {description}
        </p>
      )}
    </div>
  );
}
