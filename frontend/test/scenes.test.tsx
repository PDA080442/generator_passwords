import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULTS, sanitize } from '../src/app/settings';
import { effectsState } from '../src/app/effects';
import { buildEngine } from '../src/lib/engine';
import { RitualCard, RITUAL_MIN_SAMPLES } from '../src/components/RitualCard';
import { scalePercent, SCALE_STEPS } from '../src/components/Scenarios';
import { litSegments, SEGMENTS } from '../src/scenes/scenariosScene';
import {
  QUALITY_PRESETS,
  detectQuality,
  discAngle,
  downgradeByFrameTime,
  isWeakDevice,
  visibleTeeth,
} from '../src/scenes/quality';
import { SCENE_CONTRACT_OK, type IsSceneSafe } from '../src/scenes/types';
import { RitualPool, withRitual, type RandomSource } from '@gp/generator-core';
import { renderApp } from './helpers';

describe('effects settings (ФТ-16.7)', () => {
  it('tri-state with reduced motion: auto respects the system, on never animates when reduced', () => {
    expect(effectsState('auto', false)).toEqual({ enabled: true, animate: true });
    expect(effectsState('auto', true)).toEqual({ enabled: false, animate: false });
    expect(effectsState('on', true)).toEqual({ enabled: true, animate: false });
    expect(effectsState('off', false)).toEqual({ enabled: false, animate: false });
  });

  it('migrates the Э4 boolean and validates graphics', () => {
    expect(DEFAULTS.ui.effects).toBe('auto');
    expect(DEFAULTS.ui.graphics).toBe('auto');
    expect(sanitize({ ui: { effects: false } }).ui.effects).toBe('off');
    expect(sanitize({ ui: { effects: true } }).ui.effects).toBe('auto');
    expect(sanitize({ ui: { effects: 'on', graphics: 'high' } }).ui).toMatchObject({
      effects: 'on',
      graphics: 'high',
    });
    expect(sanitize({ ui: { effects: 'max', graphics: 'ultra' } }).ui).toMatchObject({
      effects: 'auto',
      graphics: 'auto',
    });
  });
});

describe('graphics presets (ФТ-16.8)', () => {
  it('documented values: DPR ≤ 2, FPS caps, teeth caps', () => {
    for (const p of Object.values(QUALITY_PRESETS)) {
      expect(p.dprMax).toBeLessThanOrEqual(2);
      expect(p.fps).toBeLessThanOrEqual(60);
    }
    expect(QUALITY_PRESETS.low).toMatchObject({ fps: 30, dprMax: 1, environment: false });
    expect(visibleTeeth(94, 'low')).toBe(48);
    expect(visibleTeeth(94, 'high')).toBe(94);
    expect(visibleTeeth(Number.NaN, 'high')).toBe(2);
  });

  it('auto-detection and weak devices', () => {
    expect(isWeakDevice({ deviceMemory: 2 })).toBe(true);
    expect(isWeakDevice({ saveData: true })).toBe(true);
    expect(isWeakDevice({ deviceMemory: 8 })).toBe(false);
    expect(detectQuality({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe('low');
    expect(detectQuality({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe('high');
    expect(detectQuality({ deviceMemory: 8, hardwareConcurrency: 6 })).toBe('medium');
    expect(detectQuality({ gpu: 'ANGLE (Google, SwiftShader Device)' })).toBe('low');
    expect(downgradeByFrameTime('high', 50)).toBe('medium');
    expect(downgradeByFrameTime('medium', 16)).toBe('medium');
  });

  it('disc angles depend only on the generation counter and index (no secret, no Math.random)', () => {
    expect(discAngle(3, 5)).toBe(discAngle(3, 5));
    expect(discAngle(3, 5)).not.toBe(discAngle(4, 5));
    for (let i = 0; i < 40; i++) {
      const a = discAngle(i, i);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(Math.PI * 2);
    }
  });
});

describe('scenario scale (ФТ-16.2): Pixi and CSS fallback agree', () => {
  it('1 segment = ×10 seconds on both renderers', () => {
    expect(SEGMENTS).toBe(SCALE_STEPS);
    for (const l of [-1, 0, 3.2, 7.5, 17.6, 33, 40]) {
      expect(scalePercent(l)).toBeCloseTo((litSegments(l) / SEGMENTS) * 100, 6);
    }
    expect(litSegments(Infinity)).toBe(SEGMENTS);
  });
});

describe('scene isolation (ФТ-16.3, ПР-16.7)', () => {
  it('scene inputs are numeric/enum-only at the type level', () => {
    expect(SCENE_CONTRACT_OK).toBe(true);
    const withString: IsSceneSafe<{ a: number; secret: string }> = false;
    const withNumber: IsSceneSafe<{ a: number; b: readonly number[] }> = true;
    expect([withString, withNumber]).toEqual([false, true]);
  });

  it('scene modules import only three, pixi.js and sibling scene files', () => {
    const dir = join(__dirname, '../src/scenes');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      const src = readFileSync(join(dir, f), 'utf8');
      for (const m of src.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)) {
        expect(m[1], `${f}: ${m[1]}`).toMatch(/^(three(\/|$)|pixi\.js(\/unsafe-eval)?$|\.\/)/);
      }
      expect(src).not.toMatch(/localStorage|sessionStorage|fetch\(|sendBeacon|Math\.random/);
    }
  });
});

describe('ritual (ФТ-20)', () => {
  it('ПР-20.6: the estimate is identical with and without the ritual; the value changes', () => {
    const engine = buildEngine('password', DEFAULTS);
    // Детерминированный «базовый» источник (счётчик) — только для теста.
    const counter = (): RandomSource => {
      let n = 0;
      return {
        getRandomValues: <T extends ArrayBufferView>(a: T) => {
          const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
          for (let i = 0; i < b.length; i++) b[i] = (n++ * 167 + 13) & 0xff;
          return a;
        },
      };
    };
    const pool = new RitualPool();
    for (let i = 0; i < 64; i++) pool.add(i, i * 2, i * 16.7, 0.5);
    const plain = engine.generate(counter());
    const mixed = engine.generate(withRitual(counter(), pool.seed()));
    expect(mixed.entropyBits).toBe(plain.entropyBits);
    expect(mixed.entropyBits).toBe(engine.estimate!.entropyBits);
    expect(mixed.value).not.toBe(plain.value);
  });

  it('is opt-in, collects pointer samples in memory and hands a mixed source to the generator', () => {
    const onApply = vi.fn((src: RandomSource) => {
      const a = src.getRandomValues(new Uint32Array(4));
      expect(a).toHaveLength(4);
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderApp(<RitualCard onApply={onApply} />);
    expect(screen.queryByTestId('ritual-pad')).toBeNull();
    expect(screen.getByText(/Оценка стойкости от жеста не меняется/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ritual-start'));
    const pad = screen.getByTestId('ritual-pad');
    const apply = screen.getByRole('button', { name: 'Сгенерировать с перемешиванием' });
    expect(apply).toBeDisabled();
    act(() => {
      for (let i = 0; i < RITUAL_MIN_SAMPLES + 8; i++)
        fireEvent.pointerMove(pad, { clientX: i * 3, clientY: i * 2, pressure: 0.5 });
    });
    expect(apply).toBeEnabled();
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('ritual-status')).toHaveTextContent('Оценка стойкости та же');
    expect(screen.queryByTestId('ritual-pad')).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it('can be skipped', () => {
    const onApply = vi.fn();
    renderApp(<RitualCard onApply={onApply} />);
    fireEvent.click(screen.getByTestId('ritual-start'));
    fireEvent.click(screen.getByRole('button', { name: 'Пропустить' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByTestId('ritual-status')).toHaveTextContent('Перемешивание пропущено');
  });
});
