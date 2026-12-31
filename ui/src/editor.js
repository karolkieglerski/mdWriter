// Konfiguracja CodeMirror wspólna dla obu widoków.
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, drawSelection, dropCursor, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { htmlLanguage } from '@codemirror/lang-html';
import { cssLanguage } from '@codemirror/lang-css';
import { jsonLanguage } from '@codemirror/lang-json';
import { pythonLanguage } from '@codemirror/lang-python';
import { rustLanguage } from '@codemirror/lang-rust';
import { tags } from '@lezer/highlight';
import { docPath, docPlatform, livePreview, refresh } from './live.js';
import { insertLink, toggleInline } from './format.js';
import { language, t } from './i18n.js';

const LANGUAGES = {
  js: javascriptLanguage, javascript: javascriptLanguage, jsx: jsxLanguage,
  ts: typescriptLanguage, typescript: typescriptLanguage, tsx: tsxLanguage,
  html: htmlLanguage, css: cssLanguage, json: jsonLanguage,
  py: pythonLanguage, python: pythonLanguage, rs: rustLanguage, rust: rustLanguage,
};

const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.labelName], color: 'var(--muted)' },
  { tag: tags.url, color: 'var(--muted)' },
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: 'var(--syn-keyword)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--syn-string)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syn-number)' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--syn-function)' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: 'var(--syn-type)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--syn-property)' },
]));

const rawColors = syntaxHighlighting(HighlightStyle.define([
  { tag: tags.heading, color: 'var(--accent)', fontWeight: '600' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, color: 'var(--accent)' },
]));

const PHRASES = {
  Find: 'Znajdź', Replace: 'Zamień na', next: 'następny', previous: 'poprzedni', all: 'wszystkie',
  'match case': 'wielkość liter', regexp: 'regexp', 'by word': 'całe słowa', replace: 'zamień',
  'replace all': 'zamień wszystkie', close: 'zamknij', 'current match': 'bieżące trafienie',
  'on line': 'w wierszu', 'replaced $ matches': 'zamieniono: $', 'replaced match on line $': 'zamieniono w wierszu $',
  'Go to line': 'Przejdź do wiersza', go: 'przejdź',
};

const modeSlot = new Compartment();
const pathSlot = new Compartment();
const platformSlot = new Compartment();

const modeExtensions = (mode) => (mode === 'live'
  ? [livePreview, EditorView.editorAttributes.of({ class: 'mode-live' })]
  : [rawColors, EditorView.editorAttributes.of({ class: 'mode-raw' })]);

export function createState(text, { mode, path, onChange, platform = 'windows' }) {
  return EditorState.create({
    doc: text,
    extensions: [
      history(),
      drawSelection(),
      dropCursor(),
      EditorView.lineWrapping,
      search({ top: true }),
      EditorState.phrases.of(language() === 'pl' ? PHRASES : {}),
      keymap.of([
        { key: 'Mod-b', run: toggleInline('**') },
        { key: 'Mod-i', run: toggleInline('*') },
        { key: 'Mod-k', run: insertLink },
        ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab,
      ]),
      markdown({ base: markdownLanguage, codeLanguages: (info) => LANGUAGES[info.toLowerCase()] ?? null }),
      colors,
      placeholder(t('Zacznij pisać…')),
      EditorView.contentAttributes.of({ 'aria-label': t('Treść pliku'), spellcheck: 'true', lang: language() }),
      EditorView.updateListener.of((u) => { if (u.docChanged) onChange(); }),
      modeSlot.of(modeExtensions(mode)),
      pathSlot.of(docPath.of(path)),
      platformSlot.of(docPlatform.of(platform)),
    ],
  });
}

/** Dopasowuje stan (np. po przełączeniu pliku) do bieżącego widoku i ścieżki. */
export function configure(view, mode, path, platform = 'windows') {
  view.dispatch({
    effects: [
      modeSlot.reconfigure(modeExtensions(mode)),
      pathSlot.reconfigure(docPath.of(path)),
      platformSlot.reconfigure(docPlatform.of(platform)),
    ],
  });
  view.dispatch({ effects: refresh.of(view.hasFocus) });
}

export { EditorView };
