# Отчёт Э9 «Стабилизация и сквозная проверка» (2026-12-06, Красноярск UTC+7)

**Главное ограничение:** Э9 по плану проверяется на staging = прод-конфигурации. Стенда нет (О-01),
поэтому всё ниже выполнено **локально на box** (Linux, headless, без GPU): прод-сборка →
`serve-dist` (те же маршруты, CSP и заголовки, что Caddy) и отдельно **прод-шаблон Caddy** локально,
Django + PostgreSQL 16 локально. Definition of Done Э9 **не закрыт**: ручные [Р]-проверки на устройствах
и стенд не выполнены, О-xx не решены владельцем.

## Прогоны (финальные, на коммитах Э9)
| Набор | Результат |
|---|---|
| `generator-core` (Vitest) | 470 passed |
| frontend unit/компонентные (Vitest) | 116 passed (Э8: 110; +3 serve-dist, +3 voice) |
| Playwright, Chromium + Firefox + WebKit | 279 passed, 15 skipped, 0 failed (98 тестов × 3; Э8: 82 только Chromium) |
| Живой HIBP (`GP_LIVE_HIBP=1`), 3 движка | 3 passed |
| backend pytest на PostgreSQL | 157 passed (вкл. живой бэкап/восстановление и Caddy-заголовки); без opt-in — 155 + 2 skipped |
| `npm run lint` (eslint, prettier, фразы, дерево, словарь, лицензии, evidence) | зелёный |
| `npm run typecheck` | зелёный |
| `npm audit` / `pip-audit` / gitleaks | 0 / 0 / 0 |
| `check --deploy` (prod) | только W021 (HSTS preload — намеренно до домена) |
| Lighthouse (локально, мобильный) | A11y/SEO 100 везде; BP 100 (с Django); Perf 78–97; CLS ≤ 0,002 — `lighthouse.md` |

## Исправленные дефекты
1. **CLS ≈ 0,4–0,75 на всех пререндеренных страницах** — гидратация подменяла HTML на fallback
   `Suspense`. Чанк страницы (и словарь фраз) грузится до `hydrateRoot`; регресс-тест в `seo.spec.ts`.
2. **Hydration mismatch (React #418) на `/template`** — словарь из кэша на первом рендере; теперь
   `wordlist: null` до гидратации.
3. **Сцена мешала LCP/TBT** — загрузка Three.js/Pixi после `load` + `requestIdleCallback`.
4. **Нет favicon** (404 в консоли → BP 96).
5. **serve-dist**: без gzip; устаревший `index.html` после пересборки (кэш по mtime); ответы `/api`
   через прокси без CSP/CORP/Permissions-Policy и с `Server: WSGIServer/CPython`.
6. **Permissions-Policy** — приведена к НФТ-БЕЗ-04 в Caddy и serve-dist (тест сверки).
7. **Контраст на `/check` в светлой теме** — текст пароля `#f6f1e6` на светлом поле (1,02:1).
8. **Документация**: `how-it-works-evidence.md` ссылалась на несуществующую проверку хранилищ —
   добавлен тест ИНВ-04 и `lint:evidence`.
9. **Плавающие E2E** в трёх движках — клики до гидратации; маркер `html[data-hydrated]` + фикстура.

## Новые проверки Э9
Матрица движков; живой HIBP; axe на всех RU/EN маршрутах, `/s/:id` и интерактивных состояниях;
фокус-индикаторы; reduced motion; ИНВ-04 (storage/cookie/URL/title/console); CSP-негатив ПР-15.6;
журналы Django без шифртекста (ПР-22.3); только локальные голоса (ИНВ-08); заголовки
(`check-headers.mjs`, `caddy-headers-local.sh`); массовая генерация 1000 + FPS + куча (ПР-12.5/16.5/16.9);
декодирование Wi-Fi QR с экрана (разово, `wifi-qr.md`); `lighthouserc.json` (проверен `lhci autorun`).

## ADR
- ADR-005 §4 — HIBP CORS в Chrome/Firefox/WebKit-движках.
- **ADR-037** (новый, предложено) — пороги Lighthouse CI; LCP — записанное исключение до стенда.

## CI
`.github/workflows/ci.yml` (не в git, токен без права `workflow`) дополнен задачами `e2e-engines`
(Firefox/WebKit), `lighthouse` (Django + check-headers + lhci), `perf` (строгий режим) и gitleaks по
истории. Копии: `/workspace/gp-ci-workflow/ci.yml` и хранилище бота. **Не запушено.**

## Что осталось
- **Стенд (О-01):** e2e и smoke на стенде, заголовки по HTTPS + securityheaders/Observatory, HSTS
  preload, Lighthouse на стенде (LCP), журналы стенда, бэкап/восстановление на стенде (ДАН-04), 152-ФЗ.
- **Реальные устройства:** `devices.md`, `browsers.md` (Safari/Firefox, HIBP CORS ПР-15.4),
  `clipboard.md` (ПР-10.3), `voices.md` (ПР-18.2/18.5), `wifi-qr.md` (ПР-21.1/21.3), `scenes.md`
  (ПР-16.1/16.5/16.6/16.9, датчики iOS), `a11y-manual.md` (NVDA/VoiceOver), `performance.md` (ПР-12.5).
- **Решения владельца:** `open-questions.md` — особенно О-01, О-12, О-14 (блокеры), О-03/О-06
  (нет RU-словаря и карточек правил — не выдумываются), утверждение ADR-007…037, порогов ADR-037.
- **Пресеты (ПР-19.3, КП-10):** карточек сервисов нет — перепроверять нечего до О-06.
- **GitHub:** запушить workflow (токен с `workflow`), включить secret scanning и push protection.
- `CHECKLIST.md` не отмечался: в нём владелец отмечает свои решения; статус работ — в этих отчётах.
