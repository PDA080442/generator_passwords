// Тема до первой отрисовки без мигания (ФТ-23). Внешний файл, а не inline: строгая CSP (НФТ-БЕЗ-03).
// Читает только настройку темы из localStorage (там — только настройки, Р-01).
(function () {
  var choice = 'system';
  var effects = true;
  try {
    var raw = window.localStorage.getItem('pg.settings.v1');
    var ui = raw ? JSON.parse(raw).ui : null;
    if (ui && (ui.theme === 'light' || ui.theme === 'dark')) choice = ui.theme;
    if (ui && ui.effects === false) effects = false;
  } catch {
    /* хранилище недоступно — системная тема */
  }
  var dark =
    choice === 'dark' ||
    (choice === 'system' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-effects', effects ? 'on' : 'off');
})();
