# Матрица устройств (ТСТ-11, НФТ-СОВ-03) — статус

Ничего из этой таблицы на реальных устройствах **не выполнялось** (у исполнителя Э9 есть только
Linux-box без GPU). Автоматические аналоги — в соседних файлах.

| Устройство | Что пройти | Протоколы | Статус |
|---|---|---|---|
| Слабый Android (≤ 3 ГБ, Chrome) | сцены, пресеты графики, 1000 паролей, Wi-Fi QR, озвучка | `scenes.md` ПР-16.1/16.6/16.9, `performance.md`, `wifi-qr.md`, `voices.md` | ожидает |
| iPhone (Safari, 2 последние iOS) | всё выше + разрешение датчиков наклона (ритуал), VoiceOver | `scenes.md`, `a11y-manual.md`, `browsers.md` | ожидает |
| Ноутбук со встроенной графикой (Windows: Chrome, Edge, Firefox) | сцены, FPS, буфер, NVDA | `scenes.md`, `clipboard.md`, `a11y-manual.md` | ожидает |
| Mac (Safari, Chrome, Firefox) | буфер, HIBP CORS в Safari/Firefox, VoiceOver, раскладка macOS | `browsers.md`, `clipboard.md`, `a11y-manual.md` | ожидает |
| Linux desktop | смоук | `browsers.md` | частично: headless Chrome/Firefox/WebKit (авто) |
