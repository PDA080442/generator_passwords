# Матрица браузеров (ДТ-14, НФТ-СОВ-01/03) и HIBP CORS (ПР-15.2/15.4)

Статусы: **авто** — выполнено автоматически на box (Linux, headless); **ожидает** — нужно
реальное устройство/браузер, результат не выдумывается.

## Автоматически (Э9, 2026-12-06, Красноярск UTC+7)

Полный E2E-набор (`frontend/e2e`, 98 тестов на конец Э9; в первом прогоне — 83) в трёх движках Playwright 1.65.2 против
прод-сборки (`npm run build:e2e`, `serve-dist` с той же CSP, что Caddy):

```bash
cd frontend
PW_CHANNEL=chrome PW_BROWSERS=chromium,firefox,webkit npx playwright test
GP_LIVE_HIBP=1 PW_CHANNEL=chrome PW_BROWSERS=chromium,firefox,webkit npx playwright test e2e/hibp-live.spec.ts
```

| Движок | Версия | E2E | Живой HIBP |
|---|---|---|---|
| Google Chrome (headless, SwiftShader) | 156.0.8078.47 | 97 passed, 1 skipped (живой HIBP) | 200, найдено > 0 |
| Firefox (Playwright build) | 159.0 | 89 passed, 9 skipped | 200, найдено > 0 |
| WebKit (Playwright build, движок Safari) | 27.2 | 93 passed, 5 skipped | 200, найдено > 0 |

Итог финального прогона Э9: 279 passed, 15 skipped, 0 failed. Пропуски: живой HIBP без
`GP_LIVE_HIBP=1` (×3); замеры `perf`/`memory` — только Chromium (CDP, longtask); в Firefox — axe на
`/s/:id` и в интерактивных состояниях (вкладка Playwright Firefox падает под axe; `a11y-manual.md`).

Особенности движков в тестах:
- Буфер обмена: Playwright выдаёт `clipboard-read` только Chromium. В Firefox/WebKit тест
  запоминает последнее `writeText` (`e2e/fixtures/clipboard.ts`) — проверяется поведение
  приложения, **не** системный буфер и не автоочистка (ПР-10.3 — вручную, ниже).
- До гидратации у пререндеренного HTML нет обработчиков: `page.goto` в фикстуре
  `e2e/fixtures/base.ts` ждёт `html[data-hydrated="1"]`. Окно — загрузка чанка текущей страницы
  (обычно десятки мс); клик в это окно теряется — известное ограничение пререндера, проверить на
  медленном устройстве (`devices.md`).

## Ожидает реальных устройств

| Проверка | ПР | Где | Шаги / ожидание |
|---|---|---|---|
| Safari macOS (2 последние версии) | ДТ-14 | Mac | Пройти: генерация → копирование → `/check` → HIBP → `/share` (создать и открыть ссылку в приватном окне) → `/wifi` → тема/язык. Ошибок в консоли нет. |
| Safari iOS | ДТ-14, НФТ-СОВ-03 | iPhone | То же + сцена (ПР-16.1/16.5, `scenes.md`), разрешение датчиков наклона. |
| Firefox desktop (Windows/macOS) | ДТ-14 | ПК | То же. |
| Chrome Android, слабое устройство | НФТ-СОВ-03, ПР-16.6 | Android | То же + FPS сцены, генерация 1000 (ПР-12.5). |
| Edge (Windows) | ДТ-14 | ПК | Смоук: генерация, копирование, HIBP. |
| HIBP CORS в реальных Firefox и Safari | ПР-15.4 | ПК/Mac | `/check`, `password`, «Проверить в утечках» → число > 0; в DevTools → Network: один запрос `range/5BAA6` с `Add-Padding: true`, без cookie. Записать версию браузера и результат в ADR-005 §4. |
| Буфер в Chrome, Firefox, Safari | ПР-10.3 | ПК/Mac | См. `clipboard.md`. |
