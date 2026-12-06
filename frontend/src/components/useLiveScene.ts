import { useCallback, useEffect, useRef, useState } from 'react';
import { whenIdle } from '../scenes/lazy';
import { detectQuality, isWeakDevice, readDeviceHints } from '../scenes/quality';
import { useHydrated } from '../lib/hydration';
import type { FallbackReason, Quality, SceneHandle, SceneOptions } from '../scenes/types';
import type { Settings } from '../app/settings';

export type SceneState = 'static' | 'loading' | 'live' | 'fallback';

type Mount<I, H> = (host: HTMLElement, input: I, opts: SceneOptions) => H | Promise<H>;

/**
 * Общий жизненный цикл сцены (ФТ-16.5/16.6/16.9): ленивый импорт после простоя, монтирование,
 * обновление числами, пауза/анимация, dispose при размонтировании, fallback при любой ошибке.
 * Сцене передаются только числа/перечисления (`I` проверяется `IsSceneSafe` в scenes/types.ts).
 */
export function useLiveScene<I, H extends SceneHandle<I>>(
  load: () => Promise<Mount<I, H>>,
  input: I,
  inputKey: string,
  o: { enabled: boolean; animate: boolean; graphics: Settings['ui']['graphics'] },
) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const handleRef = useRef<H | null>(null);
  const inputRef = useRef(input);
  const animateRef = useRef(o.animate);
  const [live, setLive] = useState<{ attempt: number; quality: Quality } | null>(null);
  const [fail, setFail] = useState<{ attempt: number; reason: FallbackReason } | null>(null);
  const [attempt, setAttempt] = useState(0);

  // До гидратации — нейтральные подсказки, как при пререндере (иначе атрибуты HTML разойдутся).
  const hydrated = useHydrated();
  const hints = hydrated ? readDeviceHints() : {};
  const auto = o.graphics === 'auto';
  const weak = auto && isWeakDevice(hints);
  const initialQuality: Quality = o.graphics === 'auto' ? detectQuality(hints) : o.graphics;
  const run = o.enabled && !weak;

  useEffect(() => {
    inputRef.current = input;
    handleRef.current?.update(input);
    // inputKey — стабильный ключ числовых полей
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputKey]);

  useEffect(() => {
    animateRef.current = o.animate;
    handleRef.current?.setAnimate(o.animate);
  }, [o.animate]);

  useEffect(() => {
    if (!run || !host) return;
    let alive = true;
    let q = initialQuality;
    const failWith = (reason: FallbackReason) => {
      if (!alive) return;
      setFail({ attempt, reason });
      setLive(null);
    };
    const cancelIdle = whenIdle(() => {
      load()
        .then((mount) => {
          if (!alive || !host) return;
          return Promise.resolve(
            mount(host, inputRef.current, {
              quality: initialQuality,
              animate: animateRef.current,
              autoQuality: auto,
              onFallback: (r) => {
                handleRef.current?.dispose();
                handleRef.current = null;
                failWith(r);
              },
              onQuality: (next) => {
                q = next;
                if (alive && handleRef.current) setLive({ attempt, quality: next });
              },
            }),
          ).then((h) => {
            if (!alive) {
              h.dispose();
              return;
            }
            handleRef.current = h;
            h.update(inputRef.current);
            setLive({ attempt, quality: q });
          });
        })
        .catch((e: unknown) =>
          failWith(e instanceof Error && /webgl/i.test(e.message) ? 'no-webgl' : 'load-error'),
        );
    });
    return () => {
      alive = false;
      cancelIdle();
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, [run, attempt, initialQuality, auto, load, host]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  let state: SceneState;
  let reason: FallbackReason | null = null;
  if (!o.enabled) state = 'static';
  else if (weak) {
    state = 'fallback';
    reason = 'weak-device';
  } else if (fail && fail.attempt === attempt) {
    state = 'fallback';
    reason = fail.reason;
  } else if (live && live.attempt === attempt) state = 'live';
  else state = 'loading';

  const getHandle = useCallback(() => handleRef.current, []);

  return {
    /** callback-ref для контейнера сцены (React не управляет его детьми). */
    attach: setHost,
    getHandle,
    state,
    reason,
    quality: live?.quality ?? initialQuality,
    auto,
    retry,
  };
}
