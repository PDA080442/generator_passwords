# События аналитики (ФТ-26, Приложение В ТЗ)

Статус: **инструмент — предложение, ждёт решения владельца (О-04, ADR-032)**. По умолчанию
аналитика выключена: события отправляются только если сборка получила `VITE_ANALYTICS_ENDPOINT`
и `VITE_ANALYTICS_DOMAIN`, и браузер не передаёт Do Not Track / Global Privacy Control.

Единственный источник правды в коде — `frontend/src/app/analytics-events.ts`. Тест
`frontend/test/analytics.test.ts` сверяет эту таблицу с кодом (ПР-26.3): новое событие или поле
появляется только одновременно здесь и в коде.

Каждое событие содержит ещё два служебных поля, одинаковых для всех: `url` — origin сайта и
**шаблон** маршрута (`/s/:id`, `/404`; без query, `#fragment` и id ссылки) и `domain` — имя
сайта в инструменте. `page_view` уходит в инструмент под его стандартным именем `pageview`.

## Allowlist

| Событие | Поля и допустимые значения |
|---|---|
| `page_view` | `lang`: ru, en |
| `generate` | `mode`: password, passphrase, pin, template |
| `copy` | `mode`: password, passphrase, pin, template |
| `bulk_export` | `format`: txt, csv; `count`: 10-99, 100-499, 500-1000 |
| `check_run` | — |
| `hibp_check_run` | — |
| `site_rule_applied` | `slug`: slug |
| `wifi_card_created` | — |
| `secure_link_created` | `mode`: one-link, separate-key; `ttl`: 1h, 1d, 7d |
| `secure_link_opened` | — |
| `effects_toggled` | `state`: on, off; `graphics`: auto, low, medium, high |
| `theme_changed` | `value`: system, light, dark |
| `language_changed` | `value`: ru, en |

`slug` — slug опубликованной карточки правил сайта (`[a-z0-9-]`, до 40 символов), без текста
правил и без вставленного пользователем текста.

## Никогда не отправляется

Пароли, фразы, PIN и любые их производные (длина результата, хеш, префикс хеша, энтропия
конкретного значения), настройки генератора и их «отпечаток», текст на странице проверки,
вставленные правила сайтов, SSID и пароль Wi-Fi, секрет ссылки, id ссылки и ключ из
`#fragment`, query-строка, referrer, cookie, траектория жеста ритуала, идентификаторы
пользователя или устройства. Точные количества и сроки заменяются корзинами (`count`, `ttl`).

## Где отправляется

| Событие | Когда |
|---|---|
| `page_view` | смена маршрута или языка (Layout) |
| `generate` | кнопка «Ещё» и применение ритуала (не автоматическая перегенерация при смене настроек) |
| `copy` | кнопка «Скопировать» результата |
| `bulk_export` | скачивание файла в массовой генерации |
| `check_run` | первый анализ на странице проверки за визит страницы |
| `hibp_check_run` | кнопка «Проверить в утечках» |
| `site_rule_applied` | применение карточки из каталога |
| `wifi_card_created` | печать карточки Wi-Fi |
| `secure_link_created` | успешное создание ссылки |
| `secure_link_opened` | успешное открытие секрета |
| `effects_toggled` | переключатель «Эффекты» |
| `theme_changed` | выбор темы |
| `language_changed` | ссылка смены языка |
