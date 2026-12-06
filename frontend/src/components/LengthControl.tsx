import { useId, useState } from 'react';
import { useClientStyle } from '../lib/hydration';
import { useI18n } from '../i18n';

/**
 * Длина: ползунок + число, синхронно (ФТ-03.3, ПР-03.4). Ввод вне технического предела не уходит в
 * генератор: приводится к границе с видимым сообщением. Продуктового диапазона нет (Р-09).
 * Ползунок покрывает «удобный» участок до `sliderMax`, поле — весь технический предел.
 */
export function LengthControl({
  value,
  min,
  max,
  sliderMax = Math.min(max, 64),
  onChange,
  label,
  knob = true,
}: {
  value: number;
  min: number;
  max: number;
  sliderMax?: number;
  onChange: (n: number) => void;
  label: string;
  knob?: boolean;
}) {
  const cs = useClientStyle();
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState(String(value));
  const [message, setMessage] = useState<string | null>(null);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setText(String(value));
  }

  const commit = (raw: string) => {
    const n = Number(raw.trim());
    if (raw.trim() === '' || !Number.isFinite(n)) {
      setMessage(t('length.notNumber'));
      setText(String(value));
      return;
    }
    const int = Math.round(n);
    const clamped = Math.min(max, Math.max(min, int));
    setMessage(clamped !== n ? t('length.clamped', { min, max }) : null);
    setText(String(clamped));
    if (clamped !== value) onChange(clamped);
  };
  const top = Math.max(sliderMax, value);
  const pct = ((Math.min(value, top) - min) / Math.max(1, top - min)) * 100;
  return (
    <div className="knobrow">
      {knob ? (
        <div
          className="knob"
          aria-hidden="true"
          style={cs({ ['--a' as string]: `${-135 + (pct * 270) / 100}deg` })}
        >
          <i />
        </div>
      ) : null}
      <div className="len">
        <label htmlFor={`${id}-n`}>{label}</label>
        <div className="lr">
          <input
            type="range"
            min={min}
            max={top}
            step={1}
            value={value}
            aria-label={label}
            style={cs({ ['--p' as string]: `${pct}%` })}
            onChange={(e) => {
              setMessage(null);
              onChange(Number(e.target.value));
            }}
          />
          <input
            id={`${id}-n`}
            className="num"
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const n = Number(e.target.value);
              if (e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max) {
                setMessage(null);
                onChange(n);
              }
            }}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit((e.target as HTMLInputElement).value);
            }}
            aria-describedby={message ? `${id}-m` : undefined}
          />
        </div>
        {message ? (
          <p className="field-msg" id={`${id}-m`} role="status">
            {message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
