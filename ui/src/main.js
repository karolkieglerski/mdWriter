import { Text } from '@codemirror/state';
import { redo, undo } from '@codemirror/commands';
import * as L from './library.js';
import * as F from './format.js';
import { api, appWindow } from './api.js';
import { EditorView, configure, createState } from './editor.js';
import { DOC_CSS, htmlPage, renderExport } from './render.js';
import { $, ask, confirm, fillIcons, h, icon, menu, toast } from './dom.js';
import { language, setLanguage, t, translatePage } from './i18n.js';
import { smoothScroll } from './scroll.js';
import { createTree } from './tree.js';
import { applyTheme, bindWindow } from './window.js';
import { isMac, isWindowsPath, shortcutAction, shortcutLabel } from './platform.js';

let lib = L.emptyLibrary();
let selectedCategory = null;
let platformName = 'windows';
/** Otwarte pliki: id → { state, saved, crlf, bom, modified, error } */
const open = new Map();
const view = new EditorView({ parent: $('#editor') });
const stopScroll = smoothScroll(view.scrollDOM);
/** Id pliku, którego treść jest teraz w edytorze (null, gdy edytor jest ukryty). */
let shown = null;
/** Trwa okno dialogowe lub zapis; nie odświeżamy wtedy plików z dysku. */
let busy = 0;
let libraryReady = false;
let initialized = false;
let quitPending = false;
let waitingForDialog = false;
const pendingMenuActions = [];

function completeTask() {
  busy--;
  continueQuit();
}

const tree = createTree({
  get lib() { return lib; },
  get activeId() { return lib.active; },
  get selectedCategory() { return selectedCategory; },
  isDirty,
  locationTitle: (path) => isMac(platformName) && isWindowsPath(path)
    ? t('Ścieżka Windows — wskaż plik na Macu')
    : path,
  openFile: (id) => { selectCategory(null); activate(id); },
  selectCategory: (id) => { selectCategory(id); persist(); },
  changed: () => { render(); persist(); },
});

const messageOf = (e) => e?.message ?? String(e);
const fileErrorMessage = (error, path) => isMac(platformName) && isWindowsPath(path)
  ? t('Dokument był zapisany w Windows. Wskaż jego położenie na Macu.')
  : messageOf(error);
const fail = (e) => toast(messageOf(e), 'error');

// ——— Treść i szkice ———

const stateOf = (id) => (id === shown ? view.state : open.get(id)?.state);

function isDirty(f) {
  const doc = stateOf(f.id)?.doc;
  if (!doc) return f.draft != null && (f.path != null || f.draft !== '');
  const { saved } = open.get(f.id);
  return saved ? !doc.eq(saved) : f.path != null || doc.length > 0;
}

function snapshot() {
  for (const f of lib.files) {
    const doc = stateOf(f.id)?.doc;
    if (!doc) continue;
    const dirty = isDirty(f);
    f.draft = dirty ? doc.toString() : null;
    f.draftBase = dirty ? open.get(f.id).modified : null;
  }
  return structuredClone(lib);
}

let timer;
let queue = Promise.resolve();
/** Zapisuje segregator razem ze szkicami. Zapisy idą po kolei. */
function flush() {
  clearTimeout(timer);
  if (!libraryReady) return queue;
  const data = snapshot();
  const result = queue.then(() => api.saveLibrary(data));
  queue = result.catch(() => {});
  return result;
}
function persist() {
  clearTimeout(timer);
  if (!libraryReady) return;
  timer = setTimeout(() => {
    flush().catch((e) => toast(t('Nie udało się zapisać segregatora: {0}', messageOf(e)), 'error'));
  }, 400);
}

// ——— Otwieranie plików ———

const newState = (f, text) => createState(text, { mode: lib.mode, path: f.path, onChange: contentChanged, platform: platformName });

async function load(f) {
  if (!f.path) {
    open.set(f.id, { state: newState(f, f.draft ?? ''), saved: null, crlf: false, bom: false, modified: null });
    return;
  }
  if (isMac(platformName) && isWindowsPath(f.path)) {
    const message = fileErrorMessage(null, f.path);
    if (f.draft != null) {
      open.set(f.id, { state: newState(f, f.draft), saved: null, crlf: false, bom: false, modified: f.draftBase });
      toast(t('{0} Pokazuję niezapisany szkic.', message), 'error');
    } else {
      open.set(f.id, { error: message });
    }
    return;
  }
  try {
    const doc = await api.readDoc(f.path);
    open.set(f.id, {
      state: newState(f, f.draft ?? doc.text),
      saved: Text.of(doc.text.split('\n')),
      crlf: doc.crlf,
      bom: doc.bom,
      // Szkic pamięta wersję, z której powstał, więc zapis wykryje obce zmiany.
      modified: f.draft != null ? f.draftBase ?? doc.modified : doc.modified,
    });
  } catch (e) {
    if (f.draft != null) {
      open.set(f.id, { state: newState(f, f.draft), saved: null, crlf: false, bom: false, modified: f.draftBase });
      toast(t('{0} Pokazuję niezapisany szkic.', fileErrorMessage(e, f.path)), 'error');
    } else {
      open.set(f.id, { error: messageOf(e) });
    }
  }
}

/** Gdy plik bez lokalnych zmian zmienił się na dysku, pobiera nową treść. */
async function reload(f) {
  const rt = open.get(f.id);
  if (!f.path || !rt?.state || isDirty(f)) return;
  let doc;
  try { doc = await api.readDoc(f.path); } catch { return; }
  if (busy || open.get(f.id) !== rt || isDirty(f)) return;
  Object.assign(rt, { crlf: doc.crlf, bom: doc.bom, modified: doc.modified });
  const current = stateOf(f.id);
  if (current.doc.toString() === doc.text) return;
  rt.saved = Text.of(doc.text.split('\n'));
  const change = { changes: { from: 0, to: current.doc.length, insert: doc.text } };
  if (f.id === shown) view.dispatch(change);
  else rt.state = current.update(change).state;
}

function stash() {
  if (shown && open.has(shown)) open.get(shown).state = view.state;
  shown = null;
}

async function activate(id, focus = true) {
  lib.active = id;
  const f = L.file(lib, id);
  if (!open.has(id) || open.get(id).error) {
    stash();
    render();
    await load(f);
  } else {
    await reload(f);
  }
  // W międzyczasie użytkownik mógł wybrać inny plik.
  if (lib.active !== id) return;
  if (shown !== id) {
    stash();
    const rt = open.get(id);
    if (rt?.state) {
      shown = id;
      stopScroll();
      view.setState(rt.state);
      configure(view, lib.mode, f.path, platformName);
    }
  }
  render();
  view.requestMeasure();
  if (focus && shown) view.focus();
  persist();
}

function contentChanged() {
  if (!shown) return;
  tree.markDirty(shown, isDirty(L.file(lib, shown)));
  renderCrumbs();
  persist();
}

// ——— Rysowanie ———

const pathName = (categoryId) => L.pathTo(lib, categoryId).map((c) => c.name).join(' › ');

function renderCrumbs() {
  const f = L.file(lib, lib.active);
  const parts = [];
  if (f) {
    const c = L.category(lib, f.category);
    // Pełna ścieżka jest w dymku i w drzewku, tu zabrakłoby na nią miejsca.
    if (c) parts.push(h('span', { class: 'parent', title: pathName(c.id), 'data-tauri-drag-region': true }, (c.parent ? '… › ' : '') + c.name), icon('ChevronRight'));
    parts.push(h('span', { title: f.path ? tree.locationTitle(f.path) : '', 'data-tauri-drag-region': true }, f.name + (isDirty(f) ? ' •' : '')));
  }
  $('#crumbs').replaceChildren(...parts);
}

function renderEmpty() {
  const f = L.file(lib, lib.active);
  const error = f && open.get(f.id)?.error;
  $('#editor').hidden = !shown;
  $('#empty').hidden = Boolean(f && !error);
  if (error) {
    const relocate = isMac(platformName) && isWindowsPath(f.path);
    const content = relocate
      ? [
        h('p', {}, error),
        h('p', {}, t('Wybierz plik Markdown na Macu. Po wskazaniu program zapamięta jego nową ścieżkę.')),
        h('button', { class: 'btn', onclick: () => locateFile(f.id) }, t('Wskaż plik')),
      ]
      : [
        h('p', {}, error),
        h('p', {}, f.path),
        h('button', { class: 'btn', onclick: () => activate(f.id) }, t('Spróbuj ponownie')),
        h('button', { class: 'btn ghost', onclick: () => locateFile(f.id) }, t('Wskaż plik')),
      ];
    $('#empty').replaceChildren(...content);
  } else if (!f) {
    $('#empty').replaceChildren(h('p', {}, t('Wybierz plik z segregatora, utwórz nowy albo otwórz istniejący.')));
  }
}

function renderButtons() {
  const has = { file: Boolean(lib.active), category: Boolean(selectedCategory), text: Boolean(shown) };
  for (const el of document.querySelectorAll('[data-needs]')) el.disabled = !has[el.dataset.needs];
  for (const el of document.querySelectorAll('#tools button')) el.disabled = !shown;
  $('#mode').classList.toggle('raw', lib.mode === 'raw');
  for (const el of document.querySelectorAll('#mode button')) {
    el.setAttribute('aria-pressed', String(el.dataset.mode === lib.mode));
  }
  const c = L.category(lib, selectedCategory);
  $('[data-do=removeCategory]').title = c
    ? t(L.subcategories(lib, c.id).length
      ? 'Usuwa kategorię „{0}”, jej pliki przenosi na dół drzewka, a podkategorie poziom wyżej'
      : 'Usuwa kategorię „{0}”, a jej pliki przenosi na dół drzewka', c.name)
    : t('Najpierw kliknij kategorię w lewym panelu');
}

function render() {
  tree.render();
  $('#sort-name').textContent = t({ name: 'nazwa', created: 'utworzenie', modified: 'modyfikacja' }[lib.sort]);
  renderCrumbs();
  renderEmpty();
  renderButtons();
}

function selectCategory(id) {
  selectedCategory = id;
  tree.markSelected();
  renderButtons();
}

// ——— Zapis ———

/** Wykonuje jedno zadanie naraz i pokazuje jego błąd. */
const task = (fn) => async (...args) => {
  if (busy) return;
  busy++;
  try { await fn(...args); } catch (e) { fail(e); } finally { completeTask(); }
};

async function write(f, path, expected) {
  const rt = open.get(f.id);
  const { doc } = stateOf(f.id);
  const { crlf, bom } = rt;
  const text = doc.toString();
  let modified;
  try {
    modified = await api.writeDoc(path, text, { crlf, bom, expected });
  } catch (e) {
    if (e?.kind !== 'conflict') throw e;
    const ok = await confirm(t('Plik zmienił się na dysku'),
      t('Inny program zmienił „{0}” od czasu otwarcia. Zapis zastąpi tamte zmiany Twoją wersją.', f.name), t('Zastąp'));
    if (!ok) return false;
    modified = await api.writeDoc(path, text, { crlf, bom });
  }
  Object.assign(rt, { saved: doc, modified });
  return true;
}

function saved(f) {
  L.touch(lib, f.category);
  render();
  persist();
  toast(t('Zapisano {0}', f.name));
}

/** Nazwa z pierwszego nagłówka, a gdy go nie ma — nazwa z drzewka. */
function suggestedName(f) {
  if (f.path) return L.stem(f.name);
  const heading = /^#\s+(.+?)\s*#*$/m.exec(view.state.sliceDoc(0, 2000))?.[1] ?? '';
  return heading.replace(/[\\/:*?"<>|`_~[\]]/g, '').slice(0, 80).replace(/[. ]+$/, '').trim() || f.name;
}

async function doSaveAs() {
  const f = L.file(lib, shown);
  if (!f) return;
  const path = await api.pickSave(t('Zapisz jako'), suggestedName(f), 'md', f.path);
  if (!path) return;
  const other = L.fileByPath(lib, path, platformName);
  const replaced = other && other !== f ? other : null;
  if (replaced && isDirty(replaced)) {
    throw new Error(t('„{0}” jest już w segregatorze i ma niezapisane zmiany. Zapisz go najpierw albo wybierz inną nazwę.', replaced.name));
  }
  if (!await write(f, path, null)) return;
  if (replaced) {
    open.delete(replaced.id);
    L.removeFile(lib, replaced.id);
  }
  f.path = path;
  f.name = L.baseName(path);
  if (f.id === shown) configure(view, lib.mode, path, platformName);
  saved(f);
}

async function doSave() {
  const f = L.file(lib, shown);
  if (!f) return;
  if (!f.path) await doSaveAs();
  else if (await write(f, f.path, open.get(f.id).modified)) saved(f);
}

// ——— Polecenia ———

async function exportDoc(extension) {
  const f = L.file(lib, shown);
  if (!f) return;
  const source = view.state.doc.toString();
  const title = L.stem(f.name);
  const path = await api.pickSave(t('Eksport do {0}', extension.toUpperCase()), title, extension, f.path);
  if (!path) return;
  const { html, missing } = await renderExport(source, f.path);
  if (extension === 'html') {
    await api.writeDoc(path, htmlPage(title, html));
  } else {
    const page = $('#print');
    page.innerHTML = html;
    document.title = title;
    document.documentElement.dataset.exportingPdf = 'true';
    try {
      await Promise.all([...page.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      await api.exportPdf(path);
    } finally {
      page.replaceChildren();
      delete document.documentElement.dataset.exportingPdf;
      document.title = 'mdWriter';
    }
  }
  toast(t('Wyeksportowano {0}', L.baseName(path)));
  if (missing) toast(t('Nie znaleziono obrazów: {0}. Pominięto je w eksporcie.', missing), 'error');
}

function expand(categoryId) {
  for (const c of L.pathTo(lib, categoryId)) c.expanded = true;
}

/** Gdzie utworzyć kategorię: id nadrzędnej, null = kategoria główna, undefined = anulowano. */
async function askParent() {
  const c = L.category(lib, selectedCategory);
  if (!c) return null;
  const nest = L.canNest(lib, c.id);
  const answer = await ask(t('Nowa kategoria czy podkategoria?'), nest
    ? t('Zaznaczona jest kategoria „{0}”. Możesz utworzyć w niej podkategorię albo dodać osobną kategorię główną.', c.name)
    : t('„{0}” jest na najniższym poziomie, więc nie może mieć podkategorii. Możesz dodać osobną kategorię główną.', c.name), [
    { value: 'main', label: t('Nowa kategoria'), class: nest ? 'ghost' : '' },
    { value: 'sub', label: t('Podkategoria'), class: nest ? '' : 'ghost', disabled: !nest },
  ]);
  if (!answer) return undefined;
  return answer === 'sub' ? c.id : null;
}

const locateFile = task(async (id) => {
  const f = L.file(lib, id);
  if (!f) return;
  const [path] = await api.pickOpen();
  if (!path) return;
  const other = L.fileByPath(lib, path, platformName);
  if (other && other !== f) {
    if (isDirty(other)) throw new Error(t('„{0}” jest już w segregatorze i ma niezapisane zmiany. Zapisz go najpierw albo wybierz inną nazwę.', other.name));
    open.delete(other.id);
    L.removeFile(lib, other.id);
  }
  f.path = path;
  f.name = L.baseName(path);
  open.delete(f.id);
  await activate(f.id);
  render();
  persist();
});

const actions = {
  async newCategory() {
    const parent = await askParent();
    if (parent === undefined) return;
    const c = L.addCategory(lib, { parent });
    expand(parent);
    selectedCategory = c.id;
    render();
    persist();
    tree.rename(c.id);
  },
  newFile() {
    const f = L.addFile(lib, { category: selectedCategory });
    expand(selectedCategory);
    activate(f.id);
  },
  open: task(async () => {
    let last;
    for (const path of await api.pickOpen()) {
      let f = L.fileByPath(lib, path, platformName);
      if (!f) {
        try {
          const doc = await api.readDoc(path);
          f = L.addFile(lib, { name: L.baseName(path), path, category: selectedCategory, created: doc.created });
        } catch (e) {
          toast(`${L.baseName(path)}: ${messageOf(e)}`, 'error');
          continue;
        }
      }
      expand(f.category);
      last = f;
    }
    if (last) await activate(last.id);
  }),
  save: task(doSave),
  saveAs: task(doSaveAs),
  exportHtml: task(() => exportDoc('html')),
  exportPdf: task(() => exportDoc('pdf')),
  removeFile: task(async () => {
    const f = L.file(lib, lib.active);
    if (!f) return;
    if (isDirty(f) && !await confirm(t('Usunąć plik z segregatora?'),
      f.path
        ? t('„{0}” ma niezapisane zmiany, które przepadną. Plik na dysku zostanie bez zmian.', f.name)
        : t('„{0}” nie został zapisany na dysku, więc jego treść przepadnie.', f.name), t('Usuń'))) return;
    if (shown === f.id) shown = null;
    open.delete(f.id);
    L.removeFile(lib, f.id);
    lib.active = null;
    render();
    persist();
  }),
  removeCategory() {
    if (!selectedCategory) return;
    L.removeCategory(lib, selectedCategory);
    selectedCategory = null;
    render();
    persist();
  },
};

const HEADINGS = ['Zwykły tekst', 'Nagłówek 1', 'Nagłówek 2', 'Nagłówek 3', 'Nagłówek 4', 'Nagłówek 5', 'Nagłówek 6'];
const SEPARATOR = null;
const TOOLS = [
  ['Undo2', 'Cofnij (Ctrl+Z)', undo],
  ['Redo2', 'Ponów (Ctrl+Y)', redo],
  SEPARATOR,
  'heading',
  ['Bold', 'Pogrubienie (Ctrl+B)', F.toggleInline('**')],
  ['Italic', 'Kursywa (Ctrl+I)', F.toggleInline('*')],
  ['Strikethrough', 'Przekreślenie', F.toggleInline('~~')],
  ['Code', 'Kod w tekście', F.toggleInline('`')],
  SEPARATOR,
  ['List', 'Lista punktowana', F.toggleList('bullet')],
  ['ListOrdered', 'Lista numerowana', F.toggleList('ordered')],
  ['ListChecks', 'Lista zadań', F.toggleList('task')],
  ['Quote', 'Cytat', F.toggleQuote],
  SEPARATOR,
  ['Link', 'Link (Ctrl+K)', F.insertLink],
  ['Image', 'Obraz', F.insertImage],
  ['Table', 'Tabela', F.insertTable],
  ['SquareCode', 'Blok kodu', F.insertCodeBlock],
  ['Minus', 'Linia pozioma', F.insertRule],
];

function headingMenu(run) {
  const root = h('div', { class: 'menu' },
    h('button', { class: 'icon-btn', title: t('Nagłówek'), 'aria-label': t('Nagłówek'), 'aria-haspopup': 'true', 'aria-expanded': 'false' },
      icon('Heading'), h('i', { class: 'chev' }, icon('ChevronDown'))),
    h('div', { class: 'panel', inert: true },
      ...HEADINGS.map((name, level) => h('button', { class: 'item', onclick: run(F.setHeading(level)) }, t(name)))));
  menu(root);
  return root;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Zmienia widok, gdy tekst jest na chwilę wygaszony. */
async function switchMode(mode) {
  if (mode === lib.mode) return;
  lib.mode = mode;
  renderButtons();
  persist();
  if (!shown) return;
  view.focus();
  const fade = (from, to) => view.dom.animate([{ opacity: from }, { opacity: to }],
    { duration: reducedMotion.matches ? 0 : 200, easing: 'ease-in-out', fill: 'forwards' });
  const out = fade(1, 0);
  await out.finished;
  if (shown) configure(view, lib.mode, L.file(lib, shown).path, platformName);
  const back = fade(0, 1);
  await back.finished;
  out.cancel();
  back.cancel();
}

function buildToolbar() {
  const run = (command) => () => { if (shown) { command(view); view.focus(); } };
  // Kliknięcie na belce nie zabiera edytorowi zaznaczenia.
  $('#toolbar').addEventListener('mousedown', (e) => e.preventDefault());
  $('#tools').append(...TOOLS.map((tool) => {
    if (tool === SEPARATOR) return h('span', { class: 'sep' });
    if (tool === 'heading') return headingMenu(run);
    const [name, label, command] = tool;
    return h('button', { class: 'icon-btn', title: shortcutLabel(t(label), platformName), 'aria-label': shortcutLabel(t(label), platformName), onclick: run(command) }, icon(name));
  }));
  for (const button of document.querySelectorAll('#mode button')) {
    button.addEventListener('click', () => switchMode(button.dataset.mode));
  }
}

const choice = (label, chosen, onclick, props) => h('button', { class: 'item', 'aria-pressed': String(chosen), onclick, ...props },
  h('span', {}, label), chosen ? icon('Check') : null);

function fillSortMenu(panel, close) {
  panel.replaceChildren(...Object.entries(L.SORTS).map(([key, label]) => choice(t(label), key === lib.sort, () => {
    lib.sort = key;
    close(true);
    render();
    persist();
  })));
}

function fillCategoryMenu(panel, close) {
  const f = L.file(lib, lib.active);
  const move = (id) => () => {
    L.moveFile(lib, f.id, id);
    expand(id);
    close(true);
    render();
    persist();
  };
  const row = ({ category: c, depth }) => choice(c.name, c.id === f.category, move(c.id), { 'data-depth': depth, title: depth ? pathName(c.id) : null });
  let parent = null;
  const list = h('div', { class: 'panel-list' },
    ...L.categoryTree(lib).map(row),
    choice(t('Bez kategorii'), f.category === null, move(null)));
  const input = h('input', { placeholder: t('Nazwa kategorii'), maxlength: 80, 'aria-label': t('Nazwa nowej kategorii') });
  const field = h('div', { class: 'add', inert: true }, h('div', {}, input));
  const showField = (visible) => {
    field.classList.toggle('show', visible);
    field.inert = !visible;
    if (visible) input.focus();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !input.value.trim()) return;
    e.preventDefault(); // Inaczej ten sam Enter kliknąłby nowy wiersz.
    const c = L.addCategory(lib, { name: input.value, parent });
    expand(parent);
    input.value = '';
    showField(false);
    render();
    persist();
    const rows = L.categoryTree(lib);
    const at = rows.findIndex((x) => x.category === c);
    const added = row(rows[at]);
    list.children[at].before(added);
    added.focus();
  });
  const add = async () => {
    if (field.classList.contains('show')) { showField(false); return; }
    const answer = await askParent();
    if (answer === undefined) return;
    parent = answer;
    input.placeholder = parent ? t('Podkategoria w „{0}”', L.category(lib, parent).name) : t('Nazwa kategorii');
    showField(true);
  };
  panel.replaceChildren(
    h('div', { class: 'panel-head' }, t('Kategoria'),
      h('button', { class: 'icon-btn', title: t('Nowa kategoria'), 'aria-label': t('Nowa kategoria'), onclick: add }, icon('Plus'))),
    field,
    list,
  );
}

function requestQuit() {
  quitPending = true;
  continueQuit();
}

async function continueQuit() {
  if (!quitPending || !initialized || busy) return;
  const dialog = $('#confirm');
  if (dialog.open) {
    if (!waitingForDialog) {
      waitingForDialog = true;
      dialog.addEventListener('close', () => {
        waitingForDialog = false;
        continueQuit();
      }, { once: true });
    }
    return;
  }
  quitPending = false;
  busy++;
  try {
    await flush();
    await api.quitApp();
  } catch (error) {
    fail(error);
  } finally {
    completeTask();
  }
}

function handleMenuAction(action) {
  if (!initialized) {
    pendingMenuActions.push(action);
    return;
  }
  if (action === 'quit') { requestQuit(); return; }
  if (!libraryReady || quitPending || $('#confirm').open) return;
  const fileCommands = ['newFile', 'open', 'save', 'saveAs', 'exportHtml', 'exportPdf'];
  const editorCommands = {
    undo: () => undo(view),
    redo: () => redo(view),
    bold: () => F.toggleInline('**')(view),
    italic: () => F.toggleInline('*')(view),
    link: () => F.insertLink(view),
  };
  if (action === 'fullscreen') {
    task(async () => appWindow.setFullscreen(!await appWindow.isFullscreen()))();
  } else if (fileCommands.includes(action)) {
    actions[action]();
  } else if (shown && Object.hasOwn(editorCommands, action)) {
    editorCommands[action]();
    view.focus();
  }
}

function bindMenuEvents() {
  if (!isMac(platformName)) return;
  api.onMenuAction(handleMenuAction).then(() => api.menuReady()).catch(fail);
}

function bindEvents() {
  $('#theme').addEventListener('click', () => {
    lib.theme = lib.theme === 'dark' ? 'light' : 'dark';
    applyTheme(lib.theme, true);
    persist();
  });
  // Szkice są już w segregatorze, więc stronę można po prostu wczytać od nowa.
  $('#language').addEventListener('click', task(async () => {
    await flush();
    await api.setLanguage(language() === 'pl' ? 'en' : 'pl');
    location.reload();
  }));
  if (!isMac(platformName)) smoothScroll($('#tree'));
  menu($('#export-menu'));
  menu($('#sort-menu'), fillSortMenu);
  menu($('#category-menu'), fillCategoryMenu);
  for (const el of document.querySelectorAll('[data-do]')) el.addEventListener('click', () => actions[el.dataset.do]());

  window.addEventListener('keydown', (e) => {
    if ($('#confirm').open) return;
    const mac = isMac(platformName);
    const modifier = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    // Przeglądarkowe odświeżanie i drukowanie nie mają sensu w tym oknie.
    if (e.key === 'F5' || (modifier && !e.altKey && /^[rp]$/i.test(e.key))) e.preventDefault();
    const action = shortcutAction(e, platformName);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    // Skróty menu macOS wykonują polecenie tylko raz, przez zdarzenie z natywnego menu.
    if (!mac && !e.repeat) actions[action]();
  }, true);


  // Linki otwierają się w przeglądarce, nigdy w oknie programu.
  for (const type of ['click', 'auxclick']) {
    document.addEventListener(type, (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a) return;
      e.preventDefault();
      api.openUrl(a.href).catch(fail);
    });
  }

  window.addEventListener('focus', () => {
    const f = L.file(lib, shown);
    if (f && !busy) reload(f);
  });

  let warned = false;
  appWindow.onCloseRequested(async (e) => {
    try {
      await flush();
    } catch (error) {
      if (warned) return;
      warned = true;
      e.preventDefault();
      toast(t('Nie udało się zapisać szkiców: {0} Zamknij jeszcze raz, aby wyjść mimo to.', messageOf(error)), 'error');
    }
  });
}

async function init() {
  document.head.append(h('style', {}, DOC_CSS));
  platformName = await api.platform();
  document.documentElement.dataset.platform = platformName;
  bindMenuEvents();
  setLanguage(await api.language());
  translatePage(platformName);
  $('#language').textContent = language().toUpperCase();
  fillIcons();
  bindWindow(fail, platformName);
  buildToolbar();
  let loaded;
  try {
    loaded = await api.loadLibrary();
  } catch (e) {
    // Bez wczytanego segregatora nie zapisujemy niczego, żeby go nie nadpisać.
    $('#empty').hidden = false;
    $('#empty').textContent = t('Nie udało się wczytać segregatora: {0}', messageOf(e));
    return;
  }
  if (loaded.library) lib = loaded.library;
  libraryReady = true;
  if (!L.SORTS[lib.sort]) lib.sort = 'name';
  lib.theme = lib.theme === 'dark' ? 'dark' : 'light';
  applyTheme(lib.theme);
  if (loaded.recovered) toast(t('Segregator był uszkodzony. Zaczynam od nowa, kopia: {0}', loaded.recovered), 'error');
  bindEvents();
  if (L.file(lib, lib.active)) {
    await activate(lib.active, false);
  } else {
    lib.active = null;
    render();
  }
}

// Okno startuje ukryte, żeby nie mignęło w złych kolorach.
init().catch(fail).finally(() => {
  initialized = true;
  appWindow.show();
  const pending = pendingMenuActions.splice(0);
  for (const action of pending) handleMenuAction(action);
  continueQuit();
});
