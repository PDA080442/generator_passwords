# Матрица инвариантов ИНВ-01…ИНВ-17 (Э9.4, повторная проверка)

Статус на 2026-12-06 (Красноярск, UTC+7): все автоматические проверки ниже **зелёные** в прогоне Э9
(E2E — Chromium, Firefox и WebKit движки Playwright; без стенда). «Стенд» — то, что требует О-01.

| ИНВ | Суть | Автоматические проверки | Остаётся |
|---|---|---|---|
| 01 | Генерация только в браузере | фикстура `e2e/fixtures/network-invariant.ts` (каждый E2E: секрет не в URL/заголовках/теле, внешние хосты — allowlist); `generator.spec.ts` «generate, regenerate, copy…»; `source-scan.test.ts` «performs network calls only in hibp via injected fetch» | — |
| 02 | Сервер не принимает/не хранит/не логирует секреты | `test_schema_invariants.py` (`test_schema_has_no_secret_fields`, `test_no_path_segment_carries_secrets`); `test_log_leakage.py` (Э9); `api/logging.py` RedactingFilter + `test_platform.py` (CSP-отчёт без query/fragment); Caddy access.log без query (`caddy-headers-local.sh`) | логи стенда |
| 03 | Только `crypto.getRandomValues`; ритуал — XOR | `rng.test.ts`; `source-scan.test.ts` (нет `Math.random`); ESLint `no-restricted-properties`; `ritual.test.ts` ПР-20.1 | — |
| 04 | Секрет не в storage/cookie/URL/console/title | `e2e/invariants.spec.ts` «ИНВ-04…» (Э9: localStorage, sessionStorage, IndexedDB, cookie, URL, title, консоль после всех режимов, `/check`, `/share`, `/wifi`); `settings.test.ts` «stores only whitelisted settings, never values»; `generator.test.tsx` «never writes the generated value to localStorage…»; ESLint `no-console` | — |
| 05 | Не в аналитике, ошибках, CSP-отчётах | `analytics.spec.ts` ПР-26.1/26.2 (allowlist, без значений); `frontend/src/lib/errors.ts` + core `errors.ts` (сообщения без значений); `test_platform.py` CSP-отчёт | Sentry-подобного нет |
| 06 | `#fragment` не уходит в сеть/Referer/логи | `generator.spec.ts` «one-time link…» (ключ не в запросах получателя); `smoke.spec.ts` «…strips the key fragment»; `analytics.spec.ts` ПР-26.2; `Referrer-Policy: no-referrer` (`check-headers.mjs`) | — |
| 07 | Сцены получают только числа | `scenes.test.tsx` «scene inputs are numeric/enum-only…», «scene modules import only…», «disc angles depend only on…»; `scenes.spec.ts` ПР-16.4; ESLint (числовые пропсы) | — |
| 08 | Озвучка — только локальные голоса | `frontend/test/voice.test.ts` (Э9: облачный голос не выбирается даже первым; без локального — `null`) | слух на устройствах (`voices.md`) |
| 09 | Единственный внешний хост — HIBP по действию | фикстура network-invariant (allowlist); `invariants.spec.ts` «ПР-15.6: CSP blocks other external hosts…» (Э9, 3 движка); `scripts/check-dist.mjs` (нет внешних ресурсов); `generator.spec.ts` HIBP «only a 5-char SHA-1 prefix…» | — |
| 10 | Ритуал не меняет оценку | `scenes.test.tsx` ПР-20.6; `scenes.spec.ts` ПР-20.4 | — |
| 11 | Энтропия точная или помечена нижней границей | `count.test.ts`, `password.test.ts`, `pin.test.ts`; `docs/spec/entropy-fixtures.md` | — |
| 12 | Нет эндпоинта для открытого пароля | `test_schema_invariants.py`; `test_secure_links.py` (лишние поля отклоняются) | — |
| 13 | `secure_link` без ключа; шифртекст удаляется; бэкапы без данных | `test_secure_links.py` (`test_table_has_no_forbidden_columns`, `test_burn_after_read_and_tombstone`, `test_expiry_clears_data`, `test_check_constraints`); `test_deploy.py` (`test_backup_excludes_secure_links_cache_and_sessions`, `test_restore_always_expires_links`); живой бэкап/восстановление `backup-roundtrip.sh` (`GP_BACKUP_ROUNDTRIP=1`) | бэкап на стенде (ДАН-04) |
| 14 | CSP/HSTS/заголовки на проде | `check-headers.mjs` против serve-dist и прод-шаблона Caddy (Э9, 10/10); `serve-dist.test.ts` (CSP и Permissions-Policy = Caddyfile); `test_caddy_template_invariants`, `test_caddy_validates` | заголовки по HTTPS на стенде, Observatory |
| 15 | В дереве нет `password_history.json`, `__pycache__`, `.env` | `npm run lint:tree`; gitleaks (Э9, чисто) | push protection в настройках GitHub |
| 16 | Пререндер не генерирует пароли | `prerender.test.tsx`; `scripts/check-seo.mjs` (ПР-25.5); `seo.spec.ts` (гидратация без расхождений) | — |
| 17 | Работа офлайн после загрузки | `generator.spec.ts` «works offline after load…» | — |
