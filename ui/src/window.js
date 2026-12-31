// Okno bez ramki Windows: własne przyciski i tryb jasny/ciemny.
import { appWindow } from './api.js';
import { $, icon } from './dom.js';
import { t } from './i18n.js';
import { isMac, shortcutLabel } from './platform.js';

const BACKGROUND = { light: '#efeee8', dark: '#262626' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

async function toggleFullscreen() {
  await appWindow.setFullscreen(!await appWindow.isFullscreen());
}

async function toggleMaximize() {
  if (await appWindow.isFullscreen()) await appWindow.setFullscreen(false);
  else await appWindow.toggleMaximize();
}

export function bindWindow(onError, platform = 'windows') {
  window.addEventListener('keydown', (e) => {
    const fullscreen = isMac(platform)
      ? e.metaKey && e.ctrlKey && e.key.toLowerCase() === 'f'
      : e.key === 'F11';
    if (!fullscreen) return;
    e.preventDefault();
    if (!e.repeat) toggleFullscreen().catch(onError);
  }, true);

  // macOS ma własne przyciski okna oraz natywne menu.
  if (isMac(platform)) return;
  const size = $('#win-size');
  const refresh = async () => {
    const large = await appWindow.isFullscreen() || await appWindow.isMaximized();
    const label = shortcutLabel(t(large ? 'Przywróć rozmiar' : 'Powiększ na cały ekran (F11 ukrywa też pasek zadań)'), platform);
    size.replaceChildren(icon(large ? 'Minimize2' : 'Maximize2'));
    size.title = label;
    size.setAttribute('aria-label', label);
  };
  $('#win-min').addEventListener('click', () => appWindow.minimize().catch(onError));
  $('#win-close').addEventListener('click', () => appWindow.close().catch(onError));
  size.addEventListener('click', () => toggleMaximize().catch(onError));
  appWindow.onResized(() => refresh().catch(() => {}));
  refresh().catch(onError);
}

export function applyTheme(theme, animate = false) {
  const apply = () => {
    document.documentElement.dataset.theme = theme;
    $('#theme').setAttribute('aria-checked', String(theme === 'dark'));
  };
  if (animate && !reduced.matches && typeof document.startViewTransition === 'function') {
    document.startViewTransition(apply);
  } else apply();
  // Tło okna widać przez chwilę przy zmianie rozmiaru, a motyw okna steruje menu systemowym.
  appWindow.setBackgroundColor(BACKGROUND[theme]).catch(() => {});
  appWindow.setTheme(theme).catch(() => {});
}
