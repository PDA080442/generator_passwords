# Сторонние компоненты в клиентской сборке

Список компонентов, попадающих в браузер (`npm ls --workspace frontend --omit=dev`), на 2026-12-06.
Инструменты разработки и тестов (Vite, Vitest, Playwright, ESLint и т. п.) в сборку не входят.

| Компонент | Версия | Лицензия | Правообладатель / источник |
|---|---|---|---|
| react, react-dom, scheduler | 19.3.1 / 19.3.1 / 0.28.0 | MIT | Meta Platforms, Inc. and affiliates |
| react-router | 8.5.3 | MIT | Remix Software Inc. / Shopify |
| @remix-run/route-pattern | 0.22.1 | MIT | Remix Software Inc. |
| cookie-es | 3.1.1 | MIT | UnJS (зависимость react-router; сайт cookie не использует) |
| qrcode-generator | 2.0.4 | MIT | Kazuhiko Arase (ADR-022) |
| @fontsource/tektur (шрифт Tektur) | 5.3.0 | SIL OFL 1.1 | The Tektur Project Authors |
| @fontsource/onest (шрифт Onest) | 5.3.2 | SIL OFL 1.1 | The Onest Project Authors |
| @fontsource/jetbrains-mono (шрифт JetBrains Mono) | 5.3.1 | SIL OFL 1.1 | The JetBrains Mono Project Authors |

## Данные

| Данные | Лицензия | Атрибуция |
|---|---|---|
| EFF Large Wordlist (`packages/generator-core/data/wordlists/en-eff-large.ts`) | CC BY 3.0 US | © Electronic Frontier Foundation, https://www.eff.org/dice. Изменено: удалены 4 слова с дефисом. |

Полные тексты лицензий MIT и SIL OFL 1.1 находятся в соответствующих пакетах (`node_modules/<пакет>/LICENSE`, где он есть)
и в исходных репозиториях. Проверка лицензий в CI — этап `deps` (ТЗ, ТСТ).
