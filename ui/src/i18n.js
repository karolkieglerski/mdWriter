// Język interfejsu. Polski tekst w kodzie jest zarazem kluczem tłumaczenia.
import { EN } from './en.js';
import { shortcutLabel } from './platform.js';

let english = false;

export function setLanguage(language) { english = language === 'en'; }
export const language = () => (english ? 'en' : 'pl');

/** t('Zapisano {0}', nazwa) */
export const t = (text, ...values) => (english ? EN[text] ?? text : text)
  .replace(/\{(\d)\}/g, (_, i) => values[i]);

/** Tłumaczy teksty i podpowiedzi zapisane w index.html. */
export function translatePage(platform = 'windows') {
  document.documentElement.lang = language();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.data.trim();
    if (text) node.data = node.data.replace(text, () => t(text));
  }
  for (const name of ['title', 'aria-label']) {
    for (const el of document.querySelectorAll(`[${name}]`)) {
      el.setAttribute(name, shortcutLabel(t(el.getAttribute(name)), platform));
    }
  }
}
