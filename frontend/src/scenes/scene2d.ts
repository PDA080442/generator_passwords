import type { SceneInput } from './lazy';

/** Заглушка сцены 2d (Э5). Принимает только числа. */
export function mount(el: HTMLElement, input: SceneInput): () => void {
  el.dataset.scene = '2d';
  el.dataset.bits = String(Math.round(input.entropyBits));
  return () => {
    delete el.dataset.scene;
    delete el.dataset.bits;
  };
}
