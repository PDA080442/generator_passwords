# Сторонние компоненты в клиентской сборке

Список компонентов, попадающих в браузер (`npm ls --workspace frontend --omit=dev`), на 2026-12-06.
Машиночитаемая копия для страницы «Лицензии» — `frontend/src/data/licenses.json`, генерируется
`node scripts/gen-licenses.mjs`; `npm run lint:licenses` сверяет её с деревом зависимостей и с этим файлом (ПР-24.3).
Инструменты разработки и тестов (Vite, Vitest, Playwright, ESLint и т. п.) в сборку не входят.

| Компонент | Версия | Лицензия | Правообладатель / источник |
|---|---|---|---|
| react, react-dom, scheduler | 19.3.1 / 19.3.1 / 0.28.0 | MIT | Meta Platforms, Inc. and affiliates |
| react-router | 8.5.3 | MIT | Remix Software Inc. / Shopify |
| @remix-run/route-pattern | 0.22.1 | MIT | Remix Software Inc. |
| cookie-es | 3.1.1 | MIT | UnJS (зависимость react-router; сайт cookie не использует) |
| qrcode-generator | 2.0.4 | MIT | Kazuhiko Arase (ADR-022) |
| three | 0.187.0 | MIT | three.js authors (ADR-010; ленивый чанк сцены A) |
| pixi.js | 8.23.0 | MIT | PixiJS / Goodboy Digital (ADR-010; ленивый чанк сцены B и ритуала) |
| earcut | 3.2.4 | ISC | Mapbox (зависимость pixi.js) |
| eventemitter3 | 5.0.4 | MIT | Arnout Kazemier (зависимость pixi.js) |
| colord | 2.14.1 | MIT | Vlad Shilov (зависимость pixi.js) |
| tiny-lru | 11.4.7 | BSD-3-Clause | Jason Mulligan (зависимость pixi.js) |
| ismobilejs | 1.1.1 | MIT | Kai Mallea (зависимость pixi.js) |
| parse-svg-path | 0.2.0 | MIT | Jake Rosoman (зависимость pixi.js; продуктом не используется) |
| @xmldom/xmldom | 0.8.15 | MIT | xmldom contributors (зависимость pixi.js; продуктом не используется) |
| gifuct-js, js-binary-schema-parser | 2.1.2 / 2.0.3 | MIT | Matt Way (зависимости pixi.js; продуктом не используются) |
| @fontsource/tektur (шрифт Tektur) | 5.3.0 | SIL OFL 1.1 | The Tektur Project Authors |
| @fontsource/onest (шрифт Onest) | 5.3.2 | SIL OFL 1.1 | The Onest Project Authors |
| @fontsource/jetbrains-mono (шрифт JetBrains Mono) | 5.3.1 | SIL OFL 1.1 | The JetBrains Mono Project Authors |

## Данные

| Данные | Лицензия | Атрибуция |
|---|---|---|
| EFF Large Wordlist (`packages/generator-core/data/wordlists/en-eff-large.ts`) | CC BY 3.0 US | © Electronic Frontier Foundation, https://www.eff.org/dice. Изменено: удалены 4 слова с дефисом. |
| «10 million passwords» (`packages/generator-core/data/common-passwords-xato.ts`, `common-pins.ts`) | Общественное достояние (заявление автора); файлы сборки SecLists — MIT | © Mark Burnett (xato.net); SecLists © Daniel Miessler и соавторы, https://github.com/danielmiessler/SecLists, коммит `c2920da8`. Изменено: нижний регистр, удаление повторов, фильтр длины; выбраны 100 частых 4-значных PIN. Подтверждено 2026-12-06. |

Полные тексты лицензий MIT, ISC, BSD-3-Clause и SIL OFL 1.1 находятся в соответствующих пакетах (`node_modules/<пакет>/LICENSE`, где он есть)
и в исходных репозиториях. Проверка лицензий в CI — этап `deps` (ТЗ, ТСТ).
