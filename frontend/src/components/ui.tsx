import { useId, type ReactNode } from 'react';
import type { StrengthLevel } from '@gp/generator-core';

export function Card({
  title,
  sub,
  className = '',
  children,
  id,
}: {
  title: string;
  sub?: string;
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  const hid = useId();
  return (
    <section className={`card ${className}`} aria-labelledby={hid} id={id}>
      <h2 id={hid}>
        {title}
        {sub ? <small>{sub}</small> : null}
      </h2>
      {children}
    </section>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
  chip,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  hint?: string;
  disabled?: boolean;
  chip?: boolean;
}) {
  const hid = useId();
  return (
    <label className={`opt${chip ? ' chipopt' : ''}${disabled ? ' disabled' : ''}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={hint ? hid : undefined}
      />
      <span className="box" aria-hidden="true" />
      <span>
        {label}
        {hint ? (
          <span className="hint" id={hid}>
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** Окраска символов результата: цифры и символы — разными цветами (НФТ-ДС-06, только DOM-текст). */
export function Colorized({ value, hidden }: { value: string; hidden?: boolean }) {
  if (hidden) return <>{'•'.repeat(Math.min([...value].length, 64))}</>;
  return (
    <>
      {[...value].map((ch, i) => {
        const cls = /\p{Nd}/u.test(ch) ? 'd' : /[\p{L}]/u.test(ch) ? undefined : 's';
        return cls ? (
          <span key={i} className={cls}>
            {ch}
          </span>
        ) : (
          <span key={i}>{ch}</span>
        );
      })}
    </>
  );
}

const LEVEL_STEPS: Record<StrengthLevel, number> = {
  'very-weak': 1,
  weak: 2,
  medium: 3,
  strong: 4,
  'very-strong': 5,
};

/** Иконка уровня — форма зависит от уровня, а не только цвет (ФТ-09.1, НФТ-ДС). */
export function LevelIcon({ level }: { level: StrengthLevel }) {
  const n = LEVEL_STEPS[level];
  return (
    <svg className="ic" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {n <= 2 ? (
        <path
          d="M9 2 17 16H1Z M9 7v4 M9 13v1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      ) : n === 3 ? (
        <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
      ) : (
        <path
          d="M9 1 16 4v5c0 4-3 7-7 8-4-1-7-4-7-8V4Z M5.5 9l2.5 2.5 4.5-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      )}
    </svg>
  );
}

export function Meter({ bits }: { bits: number }) {
  const on = Math.max(0, Math.min(16, Math.round(bits / 8)));
  return (
    <div className="meter" aria-hidden="true">
      {Array.from({ length: 16 }, (_, i) => (
        <i key={i} className={i < on ? 'on' : undefined} />
      ))}
    </div>
  );
}

export function Notice({
  kind = 'info',
  children,
}: {
  kind?: 'info' | 'warn' | 'error' | 'ok';
  children: ReactNode;
}) {
  return (
    <p className={`notice ${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      {children}
    </p>
  );
}
