# ADR-005. Прямая проверка HIBP из браузера: CORS, CSP, честное уведомление

- Статус: **Принято (Р-07)**. Блокирующая проверка О-15 выполнена **2026-12-06 — положительно**.
- Дата: 2026-12-06

## Контекст
Р-07: проверка утечек выполняется **напрямую из браузера** к Pwned Passwords API, без своего прокси;
k-анонимность (5 hex-символов SHA-1) и заголовок `Add-Padding: true`. Заголовок `Add-Padding` не входит в
CORS-safelist, поэтому браузер делает **preflight** (`OPTIONS`). Если API не отвечает браузеру — это блокер
(ФТ-15.9), прокси молча не добавляется.

## Проверка О-15 (2026-12-06, ~19:31 UTC+7, Красноярск)

### 1. curl с `Origin` (GET)
`GET https://api.pwnedpasswords.com/range/21BD1`, `Origin: https://localhost:5173`, `Add-Padding: true`:

```
HTTP/2 200
content-type: text/plain; charset=utf-8
access-control-allow-origin: *
access-control-expose-headers: Content-MD5, ETag
vary: Add-Padding
cache-control: no-store
```
Тело: ~1 900–2 100 строк `SUFFIX:COUNT` (набор меняется от запроса к запросу из-за паддинга).

### 2. curl preflight (OPTIONS)
`OPTIONS …/range/21BD1`, `Origin: https://localhost:5173`, `Access-Control-Request-Method: GET`,
`Access-Control-Request-Headers: add-padding`:

```
HTTP/2 200
access-control-allow-origin: *
access-control-allow-headers: Add-Padding
access-control-allow-methods: GET
access-control-max-age: 1728000
```

### 3. Настоящий браузер (headless Google Chrome 156.0.8078.47)
Страница с `http://localhost:8765` (secure context: `isSecureContext === true`, `crypto.subtle` доступен)
выполнила:

```js
fetch('https://api.pwnedpasswords.com/range/21BD1', {
  headers: { 'Add-Padding': 'true' },
  credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
})
```
Результат: `status 200`, ответ доступен JS (2 099 строк, из них 174 строки паддинга с `:0`). Preflight
с `Add-Padding` прошёл.

### 4. Э9: движки Playwright 1.65.2 через UI сайта (`e2e/hibp-live.spec.ts`, `GP_LIVE_HIBP=1`)
Локальный превью (`serve-dist`, прод-CSP), `/check`, пароль `password`, кнопка «Проверить в утечках»:
Google Chrome 156.0.8078.47, Firefox 159.0 (Playwright), WebKit 27.2 (Playwright) — ответ `200`,
доступен JS, на экране число совпадений > 0 (ПР-15.2), сетевой инвариант зелёный (в сеть ушёл только
префикс). Это **движки**, а не Safari на macOS/iOS и не Firefox на пользовательских ОС: проверка на
реальных устройствах остаётся ручной (`docs/qa/browsers.md`, ПР-15.4).

## Решение
1. Клиент обращается к `https://api.pwnedpasswords.com/range/<5 HEX>` напрямую, **только по явному действию**.
2. Параметры запроса: `headers: {'Add-Padding': 'true'}`, `credentials: 'omit'` (API ставит cookie
   `__cf_bm` — браузер не должен её хранить/отправлять), `referrerPolicy: 'no-referrer'`, `cache: 'no-store'`.
3. Ответ: разбор `SUFFIX:COUNT`, записи с `COUNT = 0` (паддинг) отбрасываются, сравнение суффикса без учёта
   регистра. Сохраняется только число совпадений.
4. CSP: `connect-src 'self' https://api.pwnedpasswords.com` (+ origin аналитики при необходимости, О-04).
5. Интерфейс честно сообщает: HIBP видит IP пользователя и 5-символьный префикс хеша, не пароль (ФТ-15.5).
6. Django в этом не участвует и прокси не содержит (ADR-003).

## Последствия
- Блокера по О-15 нет; ФТ-15 разрабатывается по плану.
- Если API изменит CORS-политику — ФТ-15 останавливается и выносится на решение владельца (ФТ-15.9).
- Модуль `hibp` в `generator-core` принимает внедряемый `fetch`, тесты — с моком (ПР-15.1).
