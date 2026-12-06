// Тема до первой отрисовки без мигания (ФТ-23). Внешний файл, а не inline: строгая CSP (НФТ-БЕЗ-03).
// Читает только настройки темы и эффектов из localStorage (там — только настройки, Р-01).
(function () {
  var choice = 'system';
  var effects = 'auto';
  try {
    var raw = window.localStorage.getItem('pg.settings.v1');
    var ui = raw ? JSON.parse(raw).ui : null;
    if (ui && (ui.theme === 'light' || ui.theme === 'dark')) choice = ui.theme;
    if (ui && (ui.effects === false || ui.effects === 'off')) effects = 'off';
    if (ui && ui.effects === 'on') effects = 'on';
  } catch {
    /* хранилище недоступно — системная тема */
  }
  var dark =
    choice === 'dark' ||
    (choice === 'system' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  // 'auto' уважает prefers-reduced-motion (ФТ-16.7)
  if (effects === 'auto') {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    effects = reduce ? 'off' : 'on';
  }
  document.documentElement.setAttribute('data-effects', effects);
})();
