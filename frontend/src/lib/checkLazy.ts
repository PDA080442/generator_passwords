import { useEffect, useState } from 'react';

/**
 * Оценка «своего пароля» (ФТ-14) со словарями проверки — отдельный ленивый чанк (НФТ-ПР-04):
 * грузится при открытии /check или при ручной правке результата, а не с главным экраном.
 */
export type CheckFn = (typeof import('@gp/generator-core/check'))['checkPassword'];

let cached: CheckFn | null = null;

export function loadCheck(): Promise<CheckFn> {
  return import('@gp/generator-core/check').then((m) => (cached = m.checkPassword));
}

export function useCheck(enabled: boolean): CheckFn | null {
  const [fn, setFn] = useState<CheckFn | null>(() => cached);
  useEffect(() => {
    if (!enabled || fn) return;
    let alive = true;
    void loadCheck().then((f) => alive && setFn(() => f));
    return () => {
      alive = false;
    };
  }, [enabled, fn]);
  return fn;
}
