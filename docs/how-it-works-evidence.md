# «Как это работает»: утверждение → проверка (ПР-24.2)

Каждый раздел страницы `/how-it-works` (тексты — `info.howItWorks.*` в `frontend/src/i18n/`) сверен с
поведением автоматическими тестами. При изменении поведения или текста обновляются обе стороны.
Состояние на 2026-12-06 (Э6).

| Раздел страницы | Утверждение | Инвариант | Проверка |
|---|---|---|---|
| Где создаётся пароль | Генерация в браузере; сеть — только по кнопке (HIBP, ссылка) | ИНВ-01, ИНВ-09, ИНВ-12 | `frontend/e2e/generator.spec.ts` «generate, regenerate, copy: values never reach the network»; фикстура `frontend/e2e/fixtures/network-invariant.ts` (все E2E); `packages/generator-core/test/source-scan.test.ts` «performs network calls only in hibp via injected fetch»; `backend/tests/test_schema_invariants.py::test_schema_has_no_secret_fields` |
| Как проверить самому (DevTools) | Нет запросов с паролем; HIBP — один запрос с 5 символами; в localStorage только настройки | ИНВ-01, ИНВ-04 | те же E2E + `generator.spec.ts` «HIBP: only a 5-char SHA-1 prefix…»; `frontend/test/settings.test.ts` «stores only whitelisted settings, never values» |
| Открытый код | Ссылка на репозиторий и на этот файл | — | `frontend/test/content.test.tsx` «how-it-works covers every ФТ-24.1 topic»; E2E `smoke.spec.ts` «Э6: landing guide…» |
| Источник случайности | Только `crypto.getRandomValues`, отбраковка без смещения | ИНВ-03 | `packages/generator-core/test/rng.test.ts` (отбраковка хвоста, равномерность, χ²); `source-scan.test.ts` (нет `Math.random`); правило ESLint `no-restricted-properties` |
| Энтропия | Точный подсчёт с ограничениями; иначе — помеченная нижняя граница | ИНВ-11 | `packages/generator-core/test/count.test.ts`, `password.test.ts` (F4, require-each, χ²), `docs/spec/entropy-fixtures.md` |
| Границы оценки перебора | Четыре сценария, «оценка при допущениях, не гарантия» | — | `packages/generator-core/test/misc.test.ts` (сценарии), `frontend/test/content.test.tsx` (текст «не гарантия»), линтер Приложения Б (класс 3) |
| «Ритуал энтропии» | Только XOR поверх CSPRNG; оценка не меняется; ничего не уходит и не хранится | ИНВ-03, ИНВ-10 | `packages/generator-core/test/ritual.test.ts` ПР-20.1, ПР-20.2, ПР-20.6; `frontend/e2e/scenes.spec.ts` «ПР-20.4: ritual gesture stays in memory…», «ritual can be skipped…» |
| Анимации | Сцены получают только числа; reduced motion → статично | ИНВ-07 | `frontend/e2e/scenes.spec.ts` ПР-16.3, ПР-16.4; `frontend/test/scenes.test.tsx` |
| Границы очистки буфера | Очистка только если в буфере всё ещё наш пароль; при запрете чтения — не трогаем | — | `frontend/test/clipboard.test.tsx` (все 5 тестов) |
| Что хранится в браузере | localStorage — только настройки; пароль не в URL и заголовке | ИНВ-04 | `frontend/test/settings.test.ts`; `generator.spec.ts` «settings link restores options but not the password»; фикстура network-invariant сканирует storage/URL/title |
| Одноразовые ссылки | AES-256-GCM в браузере; ключ во `#fragment`; сервер хранит шифртекст; удаление после прочтения/срока | ИНВ-06, ИНВ-12, ИНВ-13 | `frontend/test/secureLink.test.ts`; `generator.spec.ts` «one-time link: only ciphertext goes to the API…»; `smoke.spec.ts` «one-time link page is noindex and strips the key fragment»; `backend/tests/test_secure_links.py` (`test_burn_after_read_and_tombstone`, `test_expiry_clears_data`, `test_table_has_no_forbidden_columns`) |
| Проверка утечек | 5 символов SHA-1, Add-Padding, сравнение в браузере, только по кнопке | ИНВ-09 | `generator.spec.ts` «HIBP: only a 5-char SHA-1 prefix with Add-Padding is sent, on click»; `packages/generator-core/test/misc.test.ts` (HIBP с внедрённым fetch: префикс, Add-Padding, разбор ответа) |
| Чего сайт не делает | Нет API для открытого пароля; нет сторонних скриптов; пароль не в логах/аналитике | ИНВ-02, ИНВ-05, ИНВ-09, ИНВ-12 | `backend/tests/test_schema_invariants.py`; `scripts/check-dist.mjs` (нет внешних ресурсов, inline-скриптов и стилей); `scripts/check-seo.mjs` (ПР-25.5: в статике нет похожих на пароль строк); CSP в `scripts/serve-dist.mjs` (все E2E ловят CSP-ошибки); события аналитики — только allowlist (`frontend/e2e/fixtures/network-invariant.ts`, ПР-26.1) |

Тексты страницы проходят линтер Приложения Б (`npm run lint:phrases`, тест `frontend/test/forbidden-phrases.test.ts`).
