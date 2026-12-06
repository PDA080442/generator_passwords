/**
 * Список самых частых PIN (ФТ-07.2 (г)).
 *
 * ⚠️ Источник и лицензия списка — открытый вопрос О-07 (решает владелец). Пока источник не утверждён,
 * список пуст: правила (а)–(в) из docs/spec/pin-weak.md работают, правило (г) включится после
 * добавления сюда значений с указанием источника, лицензии и даты.
 */
export const COMMON_PINS_SOURCE = {
  name: 'не выбран (О-07)',
  license: 'не определена',
  retrieved: null as string | null,
};

export const COMMON_PINS: readonly string[] = Object.freeze([]);
