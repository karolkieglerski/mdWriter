// Widok „na żywo”: ukrywa znaczniki Markdown i stylizuje tekst.
// Dokument się nie zmienia; element pod kursorem pokazuje swoje znaczniki.
import { Facet, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { imageUrl, renderFragment } from './render.js';
import { api } from './api.js';
import { t } from './i18n.js';
import { isMac, shortcutLabel } from './platform.js';

/** Ścieżka edytowanego pliku, potrzebna do obrazów o ścieżkach względnych. */
export const docPath = Facet.define({ combine: (v) => v[0] ?? null });
export const docPlatform = Facet.define({ combine: (v) => v[0] ?? 'windows' });

/** Przelicza widok; wartość mówi, czy edytor ma fokus. */
export const refresh = StateEffect.define();

// Podczas zaznaczania myszą układ jest zamrożony, żeby tekst nie uciekał spod kursora.
let pressing = false;

const focusField = StateField.define({
  create: () => false,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(refresh)) value = e.value;
    return value;
  },
});

function touched(state, from, to) {
  return state.field(focusField) && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
}

class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'md-bullet';
    el.textContent = '•';
    return el;
  }
  ignoreEvent() { return false; }
}

class Checkbox extends WidgetType {
  constructor(checked) { super(); this.checked = checked; }
  eq(other) { return other.checked === this.checked; }
  toDOM(view) {
    const el = document.createElement('input');
    el.type = 'checkbox';
    el.className = 'md-check';
    el.checked = this.checked;
    el.setAttribute('aria-label', t('Zadanie wykonane'));
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const text = view.state.doc.lineAt(view.posAtDOM(el));
      const mark = /\[[ xX]\]/.exec(text.text);
      if (!mark) return;
      const from = text.from + mark.index + 1;
      view.dispatch({ changes: { from, to: from + 1, insert: this.checked ? ' ' : 'x' } });
    });
    return el;
  }
}

class Rule extends WidgetType {
  eq() { return true; }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'md-rule';
    return el;
  }
  ignoreEvent() { return false; }
}

class Image extends WidgetType {
  constructor(src, alt, path) { super(); Object.assign(this, { src, alt, path }); }
  eq(o) { return o.src === this.src && o.alt === this.alt && o.path === this.path; }
  toDOM(view) {
    const box = document.createElement('span');
    box.className = 'md-image';
    const img = document.createElement('img');
    img.alt = this.alt;
    const fail = () => {
      box.classList.add('broken');
      box.textContent = t('Nie można wczytać obrazu: {0}', this.alt || this.src);
      view.requestMeasure();
    };
    img.onload = () => view.requestMeasure();
    img.onerror = fail;
    imageUrl(this.src, this.path).then((url) => { img.src = url; }, fail);
    box.append(img);
    return box;
  }
  destroy(dom) {
    const src = dom.querySelector('img')?.src;
    if (src?.startsWith('blob:')) URL.revokeObjectURL(src);
  }
  ignoreEvent() { return false; }
}

class Table extends WidgetType {
  constructor(source, path) { super(); this.source = source; this.path = path; }
  eq(o) { return o.source === this.source && o.path === this.path; }
  get estimatedHeight() { return this.source.split('\n').length * 38; }
  toDOM(view) {
    const el = document.createElement('div');
    el.className = 'md-table';
    el.title = t('Kliknij, aby edytować tabelę');
    el.append(renderFragment(this.source, this.path));
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('a')) return;
      e.preventDefault();
      // Kursor trafia do klikniętego wiersza (wiersz z kreskami jest pomijany).
      const row = [...el.querySelectorAll('tr')].indexOf(e.target.closest('tr'));
      const { doc } = view.state;
      const first = doc.lineAt(view.posAtDOM(el)).number;
      const line = doc.line(Math.min(doc.lines, first + (row > 0 ? row + 1 : 0)));
      view.focus();
      view.dispatch({ selection: { anchor: line.to }, effects: refresh.of(true) });
    });
    return el;
  }
  ignoreEvent() { return true; }
}

const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new Bullet() });
const rule = Decoration.replace({ widget: new Rule() });
const line = (cls) => Decoration.line({ class: cls });
const mark = (cls) => Decoration.mark({ class: cls });

const INLINE = {
  StrongEmphasis: mark('md-strong'),
  Emphasis: mark('md-em'),
  Strikethrough: mark('md-strike'),
  InlineCode: mark('md-code'),
};
const linkMark = (state) => Decoration.mark({
  class: 'md-link',
  attributes: { title: shortcutLabel(t('Ctrl + kliknięcie otwiera link'), state.facet(docPlatform)) },
});

function buildInline(view) {
  const { state } = view;
  const { doc } = state;
  const out = [];
  const add = (deco, from, to) => { if (to > from) out.push(deco.range(from, to)); };
  // Wtyczka widoku nie może zastępować końców wierszy.
  const conceal = (from, to) => {
    for (let l = doc.lineAt(from); ; l = doc.line(l.number + 1)) {
      add(hide, Math.max(from, l.from), Math.min(to, l.to));
      if (l.to >= to) break;
    }
  };
  const lines = (from, to, deco) => {
    for (let n = doc.lineAt(from).number, end = doc.lineAt(to).number; n <= end; n++) {
      out.push((typeof deco === 'function' ? deco(n) : deco).range(doc.line(n).from));
    }
  };
  const lineTouched = (pos) => { const l = doc.lineAt(pos); return touched(state, l.from, l.to); };

  const enter = (ref) => {
    const { name, from, to } = ref;
    const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
    if (heading) {
      lines(from, to, line(`md-h md-h${heading[1]}`));
      return;
    }
    switch (name) {
      case 'HeaderMark': {
        const head = ref.node.parent;
        if (touched(state, doc.lineAt(head.from).from, head.to)) break;
        const opening = from === head.from;
        conceal(
          !opening && doc.sliceString(from - 1, from) === ' ' ? from - 1 : from,
          opening && doc.sliceString(to, to + 1) === ' ' ? to + 1 : to,
        );
        break;
      }
      case 'StrongEmphasis': case 'Emphasis': case 'Strikethrough': case 'InlineCode': {
        add(INLINE[name], from, to);
        if (touched(state, from, to)) break;
        conceal(ref.node.firstChild.from, ref.node.firstChild.to);
        conceal(ref.node.lastChild.from, ref.node.lastChild.to);
        break;
      }
      case 'Escape':
        if (!touched(state, from, to)) conceal(from, from + 1);
        break;
      case 'Link': {
        const marks = ref.node.getChildren('LinkMark');
        // Samo [słowo] bez adresu to zwykły tekst.
        if (marks.length < 2 || !(ref.node.getChild('URL') || ref.node.getChild('LinkLabel'))) break;
        add(linkMark(state), from, to);
        if (touched(state, from, to)) break;
        conceal(marks[0].from, marks[0].to);
        conceal(marks[1].from, to);
        // Adres jest ukryty, ale tekst linku może mieć własne formatowanie.
        break;
      }
      case 'URL':
        if (!['Link', 'Image'].includes(ref.node.parent.name)) add(linkMark(state), from, to);
        break;
      case 'Image': {
        const url = ref.node.getChild('URL');
        const marks = ref.node.getChildren('LinkMark');
        if (!url || touched(state, from, to) || doc.lineAt(from).to < to) break;
        const src = doc.sliceString(url.from, url.to).replace(/^<|>$/g, '');
        const alt = doc.sliceString(marks[0].to, marks[1].from);
        add(Decoration.replace({ widget: new Image(src, alt, state.facet(docPath)) }), from, to);
        return false;
      }
      case 'Blockquote':
        lines(from, to, line('md-quote'));
        break;
      case 'QuoteMark':
        if (!lineTouched(from)) conceal(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to);
        break;
      case 'ListMark': {
        const item = ref.node.parent;
        const start = doc.lineAt(from).from;
        if (/^\s+$/.test(doc.sliceString(start, from))) add(mark('md-indent'), start, from);
        if (item.parent.name !== 'BulletList') { add(mark('md-number'), from, to); break; }
        if (touched(state, from, to)) break;
        if (item.getChild('Task')) conceal(from, Math.min(to + 1, doc.lineAt(from).to));
        else add(bullet, from, to);
        break;
      }
      case 'TaskMarker': {
        const checked = /x/i.test(doc.sliceString(from, to));
        if (checked) add(mark('md-done'), to + 1, ref.node.parent.to);
        if (!touched(state, from - 2, to)) add(Decoration.replace({ widget: new Checkbox(checked) }), from, to);
        break;
      }
      case 'HorizontalRule':
        if (!lineTouched(from)) add(rule, from, to);
        break;
      case 'FencedCode': {
        const first = doc.lineAt(from).number;
        const last = doc.lineAt(to).number;
        lines(from, to, (n) => line(`md-block${n === first ? ' md-block-first' : ''}${n === last ? ' md-block-last' : ''}`));
        if (!touched(state, from, to)) {
          const marks = ref.node.getChildren('CodeMark');
          conceal(marks[0].from, doc.lineAt(marks[0].from).to);
          if (marks[1]) conceal(marks[1].from, marks[1].to);
        }
        break;
      }
      case 'CodeBlock': case 'HTMLBlock':
        lines(from, to, line('md-block'));
        break;
      case 'Table':
        lines(from, to, line('md-raw'));
        return false;
    }
  };

  for (const range of view.visibleRanges) syntaxTree(state).iterate({ ...range, enter });
  return Decoration.set(out, true);
}

const inlinePlugin = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = buildInline(view); }
  update(u) {
    const forced = u.transactions.some((tr) => tr.effects.some((e) => e.is(refresh)));
    if (forced || u.docChanged || u.viewportChanged || syntaxTree(u.state) !== syntaxTree(u.startState)
      || u.state.facet(docPath) !== u.startState.facet(docPath) || (u.selectionSet && !pressing)) {
      this.decorations = buildInline(u.view);
    }
  }
}, { decorations: (p) => p.decorations });

function buildTables(state) {
  const out = [];
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'Table') continue;
    const from = state.doc.lineAt(node.from).from;
    const to = state.doc.lineAt(node.to).to;
    if (touched(state, from, to)) continue;
    const widget = new Table(state.doc.sliceString(from, to), state.facet(docPath));
    out.push(Decoration.replace({ widget, block: true }).range(from, to));
  }
  return Decoration.set(out);
}

// Widżety zajmujące całe wiersze muszą pochodzić ze stanu, a nie z wtyczki widoku.
const tableField = StateField.define({
  create: buildTables,
  update(value, tr) {
    const forced = tr.effects.some((e) => e.is(refresh));
    if (forced || tr.docChanged || tr.reconfigured || syntaxTree(tr.state) !== syntaxTree(tr.startState)
      || (tr.selection && !pressing)) return buildTables(tr.state);
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const events = EditorView.domEventHandlers({
  mousedown(e, view) {

    if (e.button !== 0) return false;
    const mac = isMac(view.state.facet(docPlatform));
    const modifier = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (modifier) {
      const url = linkAt(view, view.posAtCoords({ x: e.clientX, y: e.clientY }));
      if (url) {
        e.preventDefault();
        api.openUrl(url).catch(() => {});
        return true;
      }
    }
    pressing = true;
    window.addEventListener('mouseup', () => {
      pressing = false;
      // Po obsłużeniu zdarzenia przez edytor.
      setTimeout(() => view.dispatch({ effects: refresh.of(view.hasFocus) }));
    }, { once: true });
    return false;
  },
});

function linkAt(view, pos) {
  if (pos == null) return null;
  for (let node = syntaxTree(view.state).resolveInner(pos, 1); node; node = node.parent) {
    const url = node.name === 'URL' ? node : node.name === 'Link' ? node.getChild('URL') : null;
    if (!url) continue;
    const text = view.state.sliceDoc(url.from, url.to).replace(/^<|>$/g, '');
    if (/^www\./i.test(text)) return `https://${text}`;
    return /^[^\s/:]+@/.test(text) ? `mailto:${text}` : text;
  }
  return null;
}

export const livePreview = [
  focusField,
  EditorView.focusChangeEffect.of((_, focused) => refresh.of(focused)),
  tableField,
  inlinePlugin,
  events,
];
