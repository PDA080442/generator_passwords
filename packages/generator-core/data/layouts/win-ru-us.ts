/**
 * Таблица соответствия клавиш (ФТ-17.2, ДТ-11 / О-08): физический код клавиши (`KeyboardEvent.code`)
 * → символ без Shift и с Shift. Базовая пара — Windows «Русская» (ЙЦУКЕН) ↔ «США» (QWERTY).
 * Сверка с реальными раскладками — docs/spec/layout-verification.md (ПР-17.4, ручной шаг Э9).
 */
export interface KeyChars {
  readonly code: string;
  readonly us: readonly [string, string];
  readonly ru: readonly [string, string];
}

const K = (code: string, us: string, usShift: string, ru: string, ruShift: string): KeyChars => ({
  code,
  us: [us, usShift],
  ru: [ru, ruShift],
});

export const WIN_RU_US: readonly KeyChars[] = Object.freeze([
  K('Backquote', '`', '~', 'ё', 'Ё'),
  K('Digit1', '1', '!', '1', '!'),
  K('Digit2', '2', '@', '2', '"'),
  K('Digit3', '3', '#', '3', '№'),
  K('Digit4', '4', '$', '4', ';'),
  K('Digit5', '5', '%', '5', '%'),
  K('Digit6', '6', '^', '6', ':'),
  K('Digit7', '7', '&', '7', '?'),
  K('Digit8', '8', '*', '8', '*'),
  K('Digit9', '9', '(', '9', '('),
  K('Digit0', '0', ')', '0', ')'),
  K('Minus', '-', '_', '-', '_'),
  K('Equal', '=', '+', '=', '+'),
  K('KeyQ', 'q', 'Q', 'й', 'Й'),
  K('KeyW', 'w', 'W', 'ц', 'Ц'),
  K('KeyE', 'e', 'E', 'у', 'У'),
  K('KeyR', 'r', 'R', 'к', 'К'),
  K('KeyT', 't', 'T', 'е', 'Е'),
  K('KeyY', 'y', 'Y', 'н', 'Н'),
  K('KeyU', 'u', 'U', 'г', 'Г'),
  K('KeyI', 'i', 'I', 'ш', 'Ш'),
  K('KeyO', 'o', 'O', 'щ', 'Щ'),
  K('KeyP', 'p', 'P', 'з', 'З'),
  K('BracketLeft', '[', '{', 'х', 'Х'),
  K('BracketRight', ']', '}', 'ъ', 'Ъ'),
  K('Backslash', '\\', '|', '\\', '/'),
  K('KeyA', 'a', 'A', 'ф', 'Ф'),
  K('KeyS', 's', 'S', 'ы', 'Ы'),
  K('KeyD', 'd', 'D', 'в', 'В'),
  K('KeyF', 'f', 'F', 'а', 'А'),
  K('KeyG', 'g', 'G', 'п', 'П'),
  K('KeyH', 'h', 'H', 'р', 'Р'),
  K('KeyJ', 'j', 'J', 'о', 'О'),
  K('KeyK', 'k', 'K', 'л', 'Л'),
  K('KeyL', 'l', 'L', 'д', 'Д'),
  K('Semicolon', ';', ':', 'ж', 'Ж'),
  K('Quote', "'", '"', 'э', 'Э'),
  K('KeyZ', 'z', 'Z', 'я', 'Я'),
  K('KeyX', 'x', 'X', 'ч', 'Ч'),
  K('KeyC', 'c', 'C', 'с', 'С'),
  K('KeyV', 'v', 'V', 'м', 'М'),
  K('KeyB', 'b', 'B', 'и', 'И'),
  K('KeyN', 'n', 'N', 'т', 'Т'),
  K('KeyM', 'm', 'M', 'ь', 'Ь'),
  K('Comma', ',', '<', 'б', 'Б'),
  K('Period', '.', '>', 'ю', 'Ю'),
  K('Slash', '/', '?', '.', ','),
  K('Space', ' ', ' ', ' ', ' '),
]);
