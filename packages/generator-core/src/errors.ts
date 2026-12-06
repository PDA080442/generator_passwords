/**
 * Типизированные ошибки ядра (ТЗ §9.4). `code` — машинный код для локализации в UI.
 * Сообщения и `details` никогда не содержат сгенерированных значений (ИНВ-05).
 */
export class CoreError extends Error {
  readonly code: string;
  readonly details: Readonly<Record<string, string | number>>;

  constructor(code: string, message: string, details: Record<string, string | number> = {}) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.details = Object.freeze({ ...details });
  }
}

/** Значение вне технического предела `LIMITS` (ФТ-03.6). */
export class LimitError extends CoreError {}

/** Некорректная комбинация опций (нет наборов, пустой набор, длина меньше числа обязательных наборов…). */
export class InvalidOptionsError extends CoreError {}

/** Ограничения слишком жёсткие: допустимых строк нет или вероятность принятия слишком мала (ФТ-02.2). */
export class ConstraintTooStrictError extends CoreError {}

/** Нет `crypto.getRandomValues` (не secure context) — генерация не выполняется (ФТ-01.6). */
export class UnsupportedEnvironmentError extends CoreError {}
