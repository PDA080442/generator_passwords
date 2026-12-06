import { sha256 } from './sha256';
import type { RandomSource } from './rng';

/**
 * «Ритуал энтропии» (ФТ-20, ДТ-10, ИНВ-03/10) — **только добавка** к CSPRNG.
 *
 * Пул отсчётов жеста живёт в памяти; из него выводится 32-байтное зерно (SHA-256 пула), а из зерна —
 * поток SHA-256(seed ‖ counter). Каждый байт от `crypto.getRandomValues` XOR-ится с потоком. Выход CSPRNG
 * равномерен и независим от пула, поэтому результат остаётся равномерным при любом пуле, включая нулевой.
 * Оценка энтропии от ритуала не меняется. Время/координаты передаёт вызывающий код: ядро не читает часы.
 */
export const RITUAL_MAX_SAMPLES = 4096;
/** Сколько отсчётов UI считает «достаточно поводили» — только для индикатора прогресса. */
export const RITUAL_TARGET_SAMPLES = 256;

const SAMPLE_BYTES = 32; // 4 × float64: x, y, t, давление/ускорение

export class RitualPool {
  private buf: Float64Array;
  private count = 0;
  private written = 0;

  constructor(private readonly max = RITUAL_MAX_SAMPLES) {
    this.buf = new Float64Array(max * 4);
  }

  /** Добавить отсчёт; при переполнении пишет по кругу (последние `max` отсчётов). */
  add(x: number, y: number, t: number, extra = 0): void {
    const i = (this.written % this.max) * 4;
    this.buf[i] = Number.isFinite(x) ? x : 0;
    this.buf[i + 1] = Number.isFinite(y) ? y : 0;
    this.buf[i + 2] = Number.isFinite(t) ? t : 0;
    this.buf[i + 3] = Number.isFinite(extra) ? extra : 0;
    this.written++;
    this.count = Math.min(this.count + 1, this.max);
  }

  get size(): number {
    return this.count;
  }

  /** Зерно 32 байта — SHA-256 сырых отсчётов (порядок записи). */
  seed(): Uint8Array {
    const n = this.count;
    const start = this.written > this.max ? this.written % this.max : 0;
    const raw = new Uint8Array(n * SAMPLE_BYTES + 4);
    const view = new DataView(raw.buffer);
    for (let k = 0; k < n; k++) {
      const src = ((start + k) % this.max) * 4;
      for (let j = 0; j < 4; j++)
        view.setFloat64(k * SAMPLE_BYTES + j * 8, this.buf[src + j] as number);
    }
    view.setUint32(n * SAMPLE_BYTES, n);
    const out = sha256(raw);
    raw.fill(0);
    return out;
  }

  /** Очистить пул (ФТ-20.6): затирает буфер. */
  clear(): void {
    this.buf.fill(0);
    this.count = 0;
    this.written = 0;
  }
}

/** Детерминированный поток байтов SHA-256(seed ‖ counter_be32) — ФТ-20.2. */
export class RitualStream {
  private block: Uint8Array = new Uint8Array(0);
  private pos = 0;
  private counter = 0;
  private readonly input: Uint8Array;

  constructor(seed: Uint8Array) {
    this.input = new Uint8Array(seed.length + 4);
    this.input.set(seed);
  }

  next(): number {
    if (this.pos >= this.block.length) {
      new DataView(this.input.buffer).setUint32(this.input.length - 4, this.counter++);
      this.block = sha256(this.input);
      this.pos = 0;
    }
    return this.block[this.pos++] as number;
  }

  wipe(): void {
    this.input.fill(0);
    this.block.fill(0);
  }
}

/**
 * Источник случайности с ритуалом: тот же `base` (по умолчанию — `crypto.getRandomValues`),
 * плюс XOR с потоком ритуала (ФТ-20.2, ПР-20.1). Rejection sampling выполняет `Random` поверх.
 */
export function withRitual(base: RandomSource, seed: Uint8Array): RandomSource {
  const stream = new RitualStream(seed);
  return {
    getRandomValues<T extends ArrayBufferView>(array: T): T {
      base.getRandomValues(array);
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      for (let i = 0; i < bytes.length; i++) bytes[i] = (bytes[i] as number) ^ stream.next();
      return array;
    },
  };
}
