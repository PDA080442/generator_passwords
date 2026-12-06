import { useCallback, useEffect, useRef, useState } from 'react';
import { CoreError, type Generated, type RandomSource } from '@gp/generator-core';
import type { Engine } from './engine';
import { useSession } from '../app/state';
import { useHydrated } from './hydration';

interface Out {
  result: Generated | null;
  error: CoreError | null;
}

function run(e: Engine, source?: RandomSource): Out {
  if (e.error || e.needsWordlist) return { result: null, error: e.error };
  try {
    return { result: e.generate(source), error: null };
  } catch (err) {
    return {
      result: null,
      error: err instanceof CoreError ? err : new CoreError('unknown', 'generation failed'),
    };
  }
}

/**
 * Текущее сгенерированное значение — только в состоянии React (память вкладки). Новое значение —
 * при смене настроек (`key`) и по кнопке «Ещё». В историю — только если пользователь сам её
 * включил (Р-08).
 */
export function useGenerated(engine: Engine, mode: string, key: string) {
  const { historyEnabled, addHistory } = useSession();
  // До гидратации значения нет (плейсхолдер): пререндер не генерирует пароли (ИНВ-16, ФТ-25.2).
  const hydrated = useHydrated();
  const [out, setOut] = useState<Out | null>(() => (hydrated ? run(engine) : null));
  const [prevKey, setPrevKey] = useState(key);
  if (hydrated && out === null) setOut(run(engine));
  /** Номер генерации — только для анимации сцен (поворот дисков); с паролем не связан. */
  const [seq, setSeq] = useState(0);
  if (hydrated && key !== prevKey) {
    // «Подстройка состояния при смене пропсов» (react.dev): без лишнего эффекта и кадра со старым значением.
    setPrevKey(key);
    setOut(run(engine));
    setSeq((n) => n + 1);
  }

  const regenerate = useCallback(
    (source?: RandomSource) => {
      setOut(run(engine, source));
      setSeq((n) => n + 1);
    },
    [engine],
  );

  const recorded = useRef<Generated | null>(null);
  useEffect(() => {
    const r = out?.result;
    if (!historyEnabled || !r || recorded.current === r) return;
    recorded.current = r;
    addHistory(r.value, mode);
  }, [out?.result, historyEnabled, addHistory, mode]);

  return { result: out?.result ?? null, error: out?.error ?? null, regenerate, seq };
}
