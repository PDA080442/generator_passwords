import type { SceneInput } from './lazy';

/** Заглушка сцены 3d (Э5). Принимает только числа. */
export function mount(el: HTMLElement, input: SceneInput): () => void {
  el.dataset.scene = '3d';
  el.dataset.bits = String(Math.round(input.entropyBits));
  return () => {
    delete el.dataset.scene;
    delete el.dataset.bits;
  };
}
