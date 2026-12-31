// Drzewko w lewym panelu.
import { categoryTree, countFiles, filesIn, renameCategory, subcategories } from './library.js';
import { $, h, icon } from './dom.js';
import { t } from './i18n.js';

const HOLD_MS = 2000;

/**
 * @param app { lib, activeId, selectedCategory, isDirty(file), openFile(id), selectCategory(id), changed() }
 */
export function createTree(app) {
  const root = $('#tree');
  let ignoreClick = false;
  /** Układ narysowanego drzewka; dopóki się nie zmieni, wystarczy podmienić klasy. */
  let drawn = null;

  function fileRow(f) {
    return h('button', {
      class: 'row file',
      'data-id': f.id,
      title: f.path ? app.locationTitle(f.path) : t('Plik nie jest jeszcze zapisany na dysku'),
      onclick: () => app.openFile(f.id),
    }, icon('FileText'), h('span', { class: 'label' }, f.name), h('span', { class: 'dot', title: t('Niezapisane zmiany') }));
  }

  function categoryNode(c) {
    const content = [...subcategories(app.lib, c.id).map(categoryNode), ...filesIn(app.lib, c.id).map(fileRow)];
    const row = h('button', {
      class: 'row pill',
      'data-id': c.id,
      title: t('{0}\nPrzytrzymaj 2 s, aby zmienić nazwę', c.name),
      onclick: () => {
        if (ignoreClick) return;
        c.expanded = !c.expanded;
        app.selectCategory(c.id);
        applyState();
      },
      onkeydown: (e) => { if (e.key === 'F2') rename(c.id); },
    },
    h('span', { class: 'fold' }, icon('FolderPlus'), icon('FolderMinus')),
    h('span', { class: 'label' }, c.name),
    h('span', { class: 'count' }, String(countFiles(app.lib, c.id))));
    holdToRename(row, c.id);
    if (!content.length) content.push(h('div', { class: 'hint' }, t('Brak plików')));
    return h('div', { class: 'category', 'data-category': c.id },
      row, h('div', { class: 'files' }, h('div', {}, ...content)));
  }

  function holdToRename(row, id) {
    let timer;
    let start;
    const cancel = () => { clearTimeout(timer); row.classList.remove('holding'); };
    row.addEventListener('pointerdown', (e) => {
      ignoreClick = false;
      if (e.button !== 0) return;
      start = e;
      row.classList.add('holding');
      timer = setTimeout(() => {
        cancel();
        // Puszczenie przycisku po zmianie nazwy nie może jeszcze zwinąć kategorii.
        ignoreClick = true;
        window.addEventListener('pointerup', () => setTimeout(() => { ignoreClick = false; }), { once: true });
        rename(id);
      }, HOLD_MS);
    });
    row.addEventListener('pointermove', (e) => {
      if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 8) cancel();
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) row.addEventListener(type, cancel);
  }

  function rename(id) {
    const c = app.lib.categories.find((x) => x.id === id);
    const row = $(`.category[data-category="${id}"] > .row`, root);
    if (!c || !row) return;
    const input = h('input', { value: c.name, maxlength: 80, 'aria-label': t('Nazwa kategorii'), spellcheck: 'false' });
    let done = false;
    const finish = (save, refocus) => {
      if (done) return;
      done = true;
      if (save) renameCategory(app.lib, id, input.value);
      app.changed();
      if (refocus) $(`[data-id="${id}"]`, root)?.focus();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault(); // Inaczej ten sam Enter kliknąłby wiersz i zwinął kategorię.
        finish(true, true);
      }
      if (e.key === 'Escape') finish(false, true);
    });
    input.addEventListener('blur', () => finish(true, false));
    drawn = null;
    row.replaceWith(h('div', { class: 'row pill editing' }, icon('FolderPlus'), input));
    // Wiersz w rozwijającej się właśnie kategorii: bez widoczności nie przyjąłby fokusu,
    // a przewinąć do niego można dopiero po rozwinięciu.
    const opening = root.getAnimations({ subtree: true }).filter((a) => a.effect.target.matches('.files'));
    for (const a of opening) if (a.transitionProperty === 'visibility') a.finish();
    input.focus({ preventScroll: true });
    input.select();
    Promise.allSettled(opening.map((a) => a.finished)).then(() => input.scrollIntoView({ block: 'nearest' }));
  }

  /** Ustawia klasy zależne od stanu. Zmiany animuje CSS. */
  function applyState() {
    for (const c of app.lib.categories) {
      const node = $(`.category[data-category="${c.id}"]`, root);
      const row = node && $('.pill', node);
      if (!row) continue;
      node.classList.toggle('open', c.expanded);
      row.classList.toggle('selected', c.id === app.selectedCategory);
      row.setAttribute('aria-expanded', String(c.expanded));
    }
    for (const f of app.lib.files) {
      const row = $(`.file[data-id="${f.id}"]`, root);
      if (!row) continue;
      const active = f.id === app.activeId;
      row.classList.toggle('active', active);
      row.classList.toggle('dirty', app.isDirty(f));
      if (active) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    }
  }

  const stateClasses = () => new Map([...root.querySelectorAll('.category, [data-id]')]
    .map((el) => [el.dataset.category ?? `row:${el.dataset.id}`, el]));

  function render() {
    const files = (id) => filesIn(app.lib, id).map((f) => [f.id, f.name, f.path]);
    const layout = JSON.stringify([files(null),
      ...categoryTree(app.lib).map(({ category: c, depth }) => [c.id, c.name, depth, files(c.id)])]);
    if (layout !== drawn) {
      rebuild();
      drawn = layout;
    }
    applyState();
  }

  function rebuild() {
    const before = stateClasses();
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const top = root.scrollTop;
    const loose = filesIn(app.lib, null);
    const nodes = subcategories(app.lib).map(categoryNode);
    if (loose.length) nodes.push(h('div', { class: 'loose' }, ...loose.map(fileRow)));
    if (!nodes.length) nodes.push(h('p', { class: 'hint' }, t('Tu pojawią się Twoje kategorie i pliki.')));
    root.replaceChildren(...nodes);
    // Istniejące wiersze zaczynają od poprzedniego wyglądu, żeby zmiana była płynna.
    if (before.size) {
      for (const [key, el] of stateClasses()) {
        for (const name of ['open', 'selected', 'active']) {
          el.classList.toggle(name, before.get(key)?.classList.contains(name) ?? false);
        }
      }
      void root.offsetHeight;
    }
    root.scrollTop = top;
    if (focused) $(`[data-id="${focused}"]`, root)?.focus();
  }

  return {
    render,
    rename,
    locationTitle: app.locationTitle,
    /** Lekka aktualizacja przy pisaniu, bez przebudowy drzewka. */
    markDirty: (id, dirty) => $(`[data-id="${id}"]`, root)?.classList.toggle('dirty', dirty),
    markSelected: applyState,
  };
}
