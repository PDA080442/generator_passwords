# Пресеты: источники и журнал проверки (ФТ-08.5, ПР-08.6, Э6.4)

Данные — `packages/generator-core/data/presets.ts` (ADR-021). Пресет — стартовые настройки, а не
«официальное правило сервиса»; правила реальных сайтов — только через процесс `docs/site-rules/PROCESS.md`.

| Пресет | Источник | Что подтверждено цитатой | Проверено |
|---|---|---|---|
| `wifi` | Microsoft Learn, WLAN profile schema, `sharedKey` | WPA2PSK/WPA3SAE passPhrase: 8–63 ASCII-символа в диапазоне 32–126 | 2026-12-06 |
| `cisco` | Cisco, Security Configuration Guide IOS XE 17.9.x (Catalyst 9400), глава «Controlling Switch Access with Passwords and Privilege Levels» | enable secret при первичной настройке: 10–32 символа, ≥1 заглавная, ≥1 строчная, ≥1 цифра, без подстроки `cisco`; `?` вводится только через Ctrl-v | 2026-12-06 |
| `ad` | Microsoft Learn, «Password must meet complexity requirements» + «Minimum password length» | 3 из 4 категорий; перечень спецсимволов; Default domain policy — минимум 7 символов | 2026-12-06 |
| `pin` | `docs/spec/pin-weak.md` | внутренняя спецификация | — |

## Журнал
- **2026-12-06 (Э6.4)** — повторная проверка всех трёх внешних URL: страницы открываются, цитаты в
  `presets.ts` совпадают с текстом источников. Страница Cisco отдаёт 403 на `curl`, проверена через
  обычный HTTP-клиент с рендерингом. Замечание: в той же главе Cisco для команды `enable password`
  (не `enable secret`) указано «1–25 alphanumeric characters, cannot start with a number» — пресет
  относится к `enable secret`, это отражено в `notes`.

## Как перепроверять
1. Открыть каждый URL, найти цитату дословно.
2. Если текст изменился — обновить `constraints`, `quote`, `verifiedOn`, добавить строку в журнал,
   прогнать `npm test --workspace packages/generator-core` (`test/presets.test.ts`).
3. Если источник пропал — пресет убрать из UI до нахождения нового официального источника.
