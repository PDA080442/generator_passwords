import { useCallback, useEffect, useRef, useState } from 'react';
import { useClientStyle } from '../lib/hydration';
import {
  RITUAL_TARGET_SAMPLES,
  RitualPool,
  systemRandomSource,
  withRitual,
  type RandomSource,
} from '@gp/generator-core';
import { useI18n } from '../i18n';
import { useEffects } from '../app/effects';
import { useResolvedTheme } from '../app/useTheme';
import { loadRitualPad } from '../scenes/lazy';
import type { RitualPadInput } from '../scenes/types';
import { Card } from './ui';
import { useLiveScene } from './useLiveScene';

/** Минимум отсчётов, чтобы кнопка стала активной (чисто UX: на стойкость не влияет). */
export const RITUAL_MIN_SAMPLES = 32;

type Phase = 'idle' | 'active' | 'done' | 'skipped';
type MotionState = 'none' | 'on' | 'denied';

type MotionCtor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };

/**
 * «Ритуал энтропии» (ФТ-20, ДТ-10): необязательная добавка. Пул отсчётов — только в памяти
 * (`useRef`), не в состоянии React, не в сети, не в логах и не в localStorage; очищается после
 * использования и при уходе со страницы. Генерация: crypto.getRandomValues ⊕ поток SHA-256 пула.
 * Оценка стойкости от жеста не меняется (ИНВ-10). Никогда не включается сам (ФТ-20.4).
 */
export function RitualCard({ onApply }: { onApply: (source: RandomSource) => void }) {
  const cs = useClientStyle();
  const { t } = useI18n();
  const fx = useEffects();
  const theme = useResolvedTheme();
  const [phase, setPhase] = useState<Phase>('idle');
  const [count, setCount] = useState(0);
  const [motion, setMotion] = useState<MotionState>('none');
  const pool = useRef<RitualPool | null>(null);
  const motionHandler = useRef<((e: DeviceMotionEvent) => void) | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);

  const input: RitualPadInput = { theme };
  const { attach, ...trail } = useLiveScene(loadRitualPad, input, theme, {
    enabled: phase === 'active' && fx.enabled && fx.animate,
    animate: fx.animate,
    graphics: fx.graphics,
  });

  const stopMotion = useCallback(() => {
    if (motionHandler.current) window.removeEventListener('devicemotion', motionHandler.current);
    motionHandler.current = null;
  }, []);

  const wipe = useCallback(() => {
    pool.current?.clear();
    pool.current = null;
    stopMotion();
    setCount(0);
  }, [stopMotion]);

  useEffect(
    () => () => {
      pool.current?.clear();
      pool.current = null;
      if (motionHandler.current) window.removeEventListener('devicemotion', motionHandler.current);
    },
    [],
  );

  const start = () => {
    pool.current = new RitualPool();
    setCount(0);
    setMotion('none');
    setPhase('active');
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pool.current;
    if (!p || !padRef.current) return;
    const r = padRef.current.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    p.add(x, y, e.timeStamp, e.pressure);
    trail.getHandle()?.addPoint(x, y);
    if (fx.animate) {
      padRef.current.style.setProperty('--px', `${Math.round((x / r.width) * 100)}%`);
      padRef.current.style.setProperty('--py', `${Math.round((y / r.height) * 100)}%`);
    }
    if (p.size % 8 === 0 || p.size < 8) setCount(p.size);
  };

  const addMotion = async () => {
    const Ctor = (typeof DeviceMotionEvent === 'undefined' ? undefined : DeviceMotionEvent) as
      MotionCtor | undefined;
    if (!Ctor) {
      setMotion('denied');
      return;
    }
    try {
      if (typeof Ctor.requestPermission === 'function') {
        // iOS: разрешение только по жесту пользователя (ФТ-20.1)
        const res = await Ctor.requestPermission();
        if (res !== 'granted') {
          setMotion('denied');
          return;
        }
      }
    } catch {
      setMotion('denied');
      return;
    }
    stopMotion();
    const h = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      const p = pool.current;
      if (!p || !a) return;
      p.add(a.x ?? 0, a.y ?? 0, e.timeStamp, a.z ?? 0);
      if (p.size % 8 === 0) setCount(p.size);
    };
    motionHandler.current = h;
    window.addEventListener('devicemotion', h);
    setMotion('on');
  };

  const apply = () => {
    const p = pool.current;
    if (!p) return;
    const seed = p.seed();
    try {
      onApply(withRitual(systemRandomSource(), seed));
    } finally {
      seed.fill(0);
      wipe();
    }
    setPhase('done');
  };

  const skip = () => {
    wipe();
    setPhase('skipped');
  };

  const status =
    phase === 'active'
      ? t('ritual.started')
      : phase === 'done'
        ? t('ritual.done')
        : phase === 'skipped'
          ? t('ritual.skipped')
          : '';
  const pct = Math.min(100, (count / RITUAL_TARGET_SAMPLES) * 100);

  return (
    <Card title={t('ritual.title')} sub={t('ritual.optional')} className="ritual">
      <p className="note">{t('ritual.lead')}</p>
      {phase === 'active' ? (
        <>
          <div
            ref={padRef}
            className="pad"
            data-testid="ritual-pad"
            aria-label={t('ritual.padAria')}
            role="group"
            onPointerMove={onMove}
            onPointerDown={onMove}
          >
            <div ref={attach} className="trail" aria-hidden="true" />
            <span aria-hidden="true">{t('ritual.pad')}</span>
          </div>
          <div
            className="meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={RITUAL_TARGET_SAMPLES}
            aria-valuenow={Math.min(count, RITUAL_TARGET_SAMPLES)}
            aria-label={t('ritual.progress', {
              n: Math.min(count, RITUAL_TARGET_SAMPLES),
              target: RITUAL_TARGET_SAMPLES,
            })}
          >
            <i style={cs({ width: `${pct}%` })} />
          </div>
          <div className="acts-row">
            <button
              type="button"
              className="btn primary"
              disabled={count < RITUAL_MIN_SAMPLES}
              onClick={apply}
            >
              {t('ritual.apply')}
            </button>
            <button type="button" className="btn ghost" onClick={skip}>
              {t('ritual.skip')}
            </button>
            {typeof DeviceMotionEvent !== 'undefined' && motion === 'none' ? (
              <button type="button" className="btn small ghost" onClick={() => void addMotion()}>
                {t('ritual.motion')}
              </button>
            ) : null}
          </div>
          {motion !== 'none' ? (
            <p className="note">
              {motion === 'on' ? t('ritual.motionOn') : t('ritual.motionDenied')}
            </p>
          ) : null}
        </>
      ) : (
        <button type="button" className="btn" onClick={start} data-testid="ritual-start">
          {t('ritual.start')}
        </button>
      )}
      <p className="vh" role="status" aria-live="polite" data-testid="ritual-status">
        {status}
      </p>
    </Card>
  );
}
