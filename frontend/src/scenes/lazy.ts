/**
 * Точки ленивой загрузки тяжёлых модулей (ФТ-16.5, НФТ-ПР-04).
 * Сцены Three.js/Pixi.js получают только числа (ДТ-12, ИНВ-07). Реализация — Э5.
 */
export interface SceneInput {
  readonly entropyBits: number;
  readonly crackSeconds: readonly number[];
  readonly reducedMotion: boolean;
}

export type SceneModule = { mount(el: HTMLElement, input: SceneInput): () => void };

export const loadScene3d = (): Promise<SceneModule> => import('./scene3d');
export const loadScene2d = (): Promise<SceneModule> => import('./scene2d');
