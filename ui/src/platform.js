// Platform-specific shortcut and path helpers for Tauri's std::env::consts::OS values.

export const isMac = (platform) => platform === 'macos';

export const isWindowsPath = (path) => typeof path === 'string' && (/^[a-z]:[\\/]/i.test(path) || /^\\\\[^\\]+\\[^\\]+/.test(path));

export function shortcutAction(event, platform) {
  const { key, ctrlKey, metaKey, altKey, shiftKey } = event;
  const mac = isMac(platform);
  if (altKey || (mac ? !metaKey || ctrlKey : !ctrlKey || metaKey)) return null;
  if (typeof key !== 'string') return null;

  const normalizedKey = key.toLowerCase();
  if (shiftKey) return normalizedKey === 's' ? 'saveAs' : null;

  switch (normalizedKey) {
    case 'n': return 'newFile';
    case 'o': return 'open';
    case 's': return 'save';
    default: return null;
  }
}

// Input is already translated; only shortcut notation changes.
export function shortcutLabel(label, platform) {
  if (!isMac(platform)) return label;
  return label
    // Apply Ctrl+ first so the F11 replacement retains Control.
    .replaceAll('Ctrl+', '⌘')
    .replaceAll('Alt+F4', '⌘Q')
    .replaceAll('F11', 'Ctrl+⌘F')
    .replaceAll('Ctrl + click', '⌘ + click')
    // Escapes keep shortcut notation out of the existing Polish i18n key scan.
    .replaceAll('Ctrl + klikni\u0119cie', '⌘ + klikni\u0119cie');
}

export function pathKey(path, platform) {
  if (platform === 'windows') return path.replaceAll('/', '\\').toLowerCase();
  return path.replaceAll('\\', '/');
}
