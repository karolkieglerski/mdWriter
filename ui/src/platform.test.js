import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMac, isWindowsPath, shortcutAction, shortcutLabel, pathKey } from './platform.js';
import { setLanguage, t } from './i18n.js';

const event = (key, modifiers = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

const EN_MAXIMIZE = 'Maximize (F11 also hides the taskbar)';
const PL_MAXIMIZE = 'Powiększ na cały ekran (F11 ukrywa też pasek zadań)';

test('isMac recognizes only the Tauri macOS value', () => {
  assert.equal(isMac('macos'), true);
  for (const platform of ['windows', 'linux', 'darwin', 'MacOS', 'macOS', null, undefined]) {
    assert.equal(isMac(platform), false);
  }
});

test('file shortcuts use Control on Windows and Linux', () => {
  for (const platform of ['windows', 'linux']) {
    assert.equal(shortcutAction(event('n', { ctrlKey: true }), platform), 'newFile');
    assert.equal(shortcutAction(event('o', { ctrlKey: true }), platform), 'open');
    assert.equal(shortcutAction(event('s', { ctrlKey: true }), platform), 'save');
  }
});

test('file shortcuts use Command on macOS', () => {
  assert.equal(shortcutAction(event('N', { metaKey: true }), 'macos'), 'newFile');
  assert.equal(shortcutAction(event('o', { metaKey: true }), 'macos'), 'open');
  assert.equal(shortcutAction(event('s', { metaKey: true }), 'macos'), 'save');
});

test('Shift+S selects saveAs on every supported desktop platform', () => {
  for (const [platform, key, modifiers] of [
    ['macos', 'S', { metaKey: true, shiftKey: true }],
    ['windows', 'S', { ctrlKey: true, shiftKey: true }],
    ['linux', 's', { ctrlKey: true, shiftKey: true }],
  ]) {
    assert.equal(shortcutAction(event(key, { ...modifiers }), platform), 'saveAs');
  }
});

test('letter keys are case-insensitive even without Shift', () => {
  assert.equal(shortcutAction(event('N', { ctrlKey: true }), 'windows'), 'newFile');
  assert.equal(shortcutAction(event('O', { metaKey: true }), 'macos'), 'open');
  assert.equal(shortcutAction(event('S', { ctrlKey: true }), 'windows'), 'save');
});

test('accepts KeyboardEvent-like objects with omitted modifier flags', () => {
  assert.equal(shortcutAction({ key: 'n', ctrlKey: true }, 'windows'), 'newFile');
  assert.equal(shortcutAction({ key: 'o', metaKey: true }, 'macos'), 'open');
});

test('Control and Command are not interchangeable', () => {
  assert.equal(shortcutAction(event('n', { ctrlKey: true }), 'macos'), null);
  assert.equal(shortcutAction(event('n', { metaKey: true }), 'windows'), null);
  assert.equal(shortcutAction(event('n', { metaKey: true }), 'linux'), null);
});

test('rejects missing, conflicting, and extra modifiers', () => {
  for (const [platform, e] of [
    ['macos', event('n')],
    ['macos', event('n', { ctrlKey: true })],
    ['macos', event('n', { metaKey: true, ctrlKey: true })],
    ['macos', event('n', { metaKey: true, altKey: true })],
    ['windows', event('n')],
    ['windows', event('n', { metaKey: true })],
    ['windows', event('n', { ctrlKey: true, metaKey: true })],
    ['windows', event('n', { ctrlKey: true, altKey: true })],
    ['linux', event('s', { ctrlKey: true, altKey: true })],
  ]) {
    assert.equal(shortcutAction(e, platform), null);
  }
});

test('rejects shifted shortcuts other than saveAs', () => {
  assert.equal(shortcutAction(event('N', { ctrlKey: true, shiftKey: true }), 'windows'), null);
  assert.equal(shortcutAction(event('O', { metaKey: true, shiftKey: true }), 'macos'), null);
});

test('rejects other keys and missing keys', () => {
  for (const key of ['p', 'r', 'F4', 'Enter', 'constructor', '', undefined]) {
    assert.equal(shortcutAction(event(key, { ctrlKey: true }), 'windows'), null);
    assert.equal(shortcutAction(event(key, { metaKey: true }), 'macos'), null);
  }
});

test('shortcut labels stay unchanged on non-macOS platforms', () => {
  for (const platform of ['windows', 'linux']) {
    for (const label of [
      'Undo (Ctrl+Z)',
      'Cofnij (Ctrl+Z)',
      'Close (Alt+F4)',
      'Zamknij (Alt+F4)',
      EN_MAXIMIZE,
      PL_MAXIMIZE,
      'Ctrl + click opens the link',
      'Ctrl + kliknięcie otwiera link',
      'Saved {0}',
    ]) {
      assert.equal(shortcutLabel(label, platform), label);
    }
  }
});

test('macOS shortcut notation is replaced in English and Polish labels', () => {
  for (const [label, expected] of [
    ['Undo (Ctrl+Z)', 'Undo (⌘Z)'],
    ['Cofnij (Ctrl+Z)', 'Cofnij (⌘Z)'],
    ['Close (Alt+F4)', 'Close (⌘Q)'],
    ['Zamknij (Alt+F4)', 'Zamknij (⌘Q)'],
    [EN_MAXIMIZE, 'Maximize (Ctrl+⌘F also hides the taskbar)'],
    [PL_MAXIMIZE, 'Powiększ na cały ekran (Ctrl+⌘F ukrywa też pasek zadań)'],
    ['Ctrl + click opens the link', '⌘ + click opens the link'],
    ['Ctrl + kliknięcie otwiera link', '⌘ + kliknięcie otwiera link'],
  ]) {
    assert.equal(shortcutLabel(label, 'macos'), expected);
  }
});

test('replaces every shortcut occurrence but preserves other text and placeholders', () => {
  assert.equal(
    shortcutLabel('Saved {0} — $& — Ctrl+S / Ctrl+N / Alt+F4 / F11 / Ctrl + click / Ctrl + kliknięcie', 'macos'),
    'Saved {0} — $& — ⌘S / ⌘N / ⌘Q / Ctrl+⌘F / ⌘ + click / ⌘ + kliknięcie',
  );
  assert.equal(shortcutLabel('Ctrl+S, Ctrl+S', 'macos'), '⌘S, ⌘S');
  assert.equal(shortcutLabel('Zapisano {0}: {1}\nCtrl+S', 'macos'), 'Zapisano {0}: {1}\n⌘S');
});

test('label conversion works after i18n without corrupting interpolated values', () => {
  try {
    setLanguage('en');
    assert.equal(shortcutLabel(t(EN_MAXIMIZE), 'macos'), 'Maximize (Ctrl+⌘F also hides the taskbar)');
    assert.equal(shortcutLabel(t('Ctrl + kliknięcie otwiera link'), 'macos'), '⌘ + click opens the link');
    assert.equal(shortcutLabel(t('Zapisano {0}', '$&.md'), 'macos'), 'Saved $&.md');
    assert.equal(shortcutLabel(t('Zapisano {0}', '{1} {0}'), 'macos'), 'Saved {1} {0}');

    setLanguage('pl');
    assert.equal(shortcutLabel(t(PL_MAXIMIZE), 'macos'), 'Powiększ na cały ekran (Ctrl+⌘F ukrywa też pasek zadań)');
    assert.equal(shortcutLabel(t('Ctrl + kliknięcie otwiera link'), 'macos'), '⌘ + kliknięcie otwiera link');
  } finally {
    setLanguage('pl');
  }
});

test('Windows path keys use backslashes and lowercase, including non-ASCII text', () => {
  assert.equal(pathKey('C:/Users/Karol/Notatki/ŻÓŁW.MD', 'windows'), 'c:\\users\\karol\\notatki\\żółw.md');
  assert.equal(
    pathKey('C:/Users/Karol/File.md', 'windows'),
    pathKey('c:\\users\\karol\\FILE.MD', 'windows'),
  );
});

test('recognises Windows drive and UNC paths without confusing Mac paths', () => {
  assert.equal(isWindowsPath('C:\\Notatki\\test.md'), true);
  assert.equal(isWindowsPath('d:/Documents/test.md'), true);
  assert.equal(isWindowsPath('\\\\server\\share\\test.md'), true);
  assert.equal(isWindowsPath('/Users/karol/Documents/test.md'), false);
  assert.equal(isWindowsPath('~/Documents/test.md'), false);
  assert.equal(isWindowsPath(null), false);
});

test('macOS path keys preserve spelling and use forward slashes', () => {
  assert.equal(pathKey('/Users/Karol/Notes/Case.md', 'macos'), '/Users/Karol/Notes/Case.md');
  assert.equal(pathKey('C:\\Notatki\\Case.md', 'macos'), 'C:/Notatki/Case.md');
  assert.notEqual(pathKey('/Users/Karol/Notes.md', 'macos'), pathKey('/Users/karol/notes.md', 'macos'));
});

test('non-Windows path keys remain case-sensitive with forward slashes', () => {
  assert.equal(pathKey('/home/Karol/Notatki/A.md', 'linux'), '/home/Karol/Notatki/A.md');
  assert.equal(pathKey('C:\\Notatki\\A.md', 'linux'), 'C:/Notatki/A.md');
  assert.notEqual(pathKey('/home/Karol/A.md', 'linux'), pathKey('/home/karol/a.md', 'linux'));
});
