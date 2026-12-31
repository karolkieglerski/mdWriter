// Model segregatora: kategorie i pliki. Bez DOM i bez dostępu do dysku.

import { t } from './i18n.js';
import { pathKey as platformPathKey } from './platform.js';

export const SORTS = {
  name: 'Nazwa',
  created: 'Data utworzenia',
  modified: 'Data modyfikacji',
};

/** Ile poziomów podkategorii może mieć kategoria główna. */
export const MAX_DEPTH = 3;

const collator = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' });

export const emptyLibrary = () => ({ categories: [], files: [], sort: 'name', mode: 'live', theme: 'light', active: null });

/** Podkategorie danej kategorii (null = kategorie główne): nazwy rosnąco, daty od najnowszej. */
export function subcategories(lib, parentId = null) {
  const byName = (a, b) => collator.compare(a.name, b.name);
  const compare = lib.sort === 'name' ? byName : (a, b) => b[lib.sort] - a[lib.sort] || byName(a, b);
  return lib.categories.filter((c) => c.parent === parentId).sort(compare);
}

/** Całe drzewko w kolejności wyświetlania: [{ category, depth }]. */
export function categoryTree(lib, parentId = null, depth = 0) {
  return subcategories(lib, parentId)
    .flatMap((c) => [{ category: c, depth }, ...categoryTree(lib, c.id, depth + 1)]);
}

/** Pliki kategorii (null = bez kategorii), zawsze od najnowszego. */
export function filesIn(lib, categoryId) {
  return lib.files
    .filter((f) => f.category === categoryId)
    .sort((a, b) => b.created - a.created || collator.compare(a.name, b.name));
}

export function uniqueName(base, taken) {
  const used = new Set(taken.map((n) => n.toLocaleLowerCase('pl')));
  let name = base;
  for (let i = 2; used.has(name.toLocaleLowerCase('pl')); i++) name = `${base} ${i}`;
  return name;
}

export const category = (lib, id) => lib.categories.find((c) => c.id === id);
/** Kategorie od głównej do wskazanej. */
export function pathTo(lib, id) {
  const c = category(lib, id);
  return c ? [...pathTo(lib, c.parent), c] : [];
}
export const canNest = (lib, id) => pathTo(lib, id).length <= MAX_DEPTH;
/** Liczba plików w kategorii i jej podkategoriach. */
export const countFiles = (lib, id) => subcategories(lib, id)
  .reduce((sum, c) => sum + countFiles(lib, c.id), filesIn(lib, id).length);
export const file = (lib, id) => lib.files.find((f) => f.id === id);

/** Zmiana w podkategorii jest też zmianą kategorii nad nią. */
export function touch(lib, categoryId, now = Date.now()) {
  for (const c of pathTo(lib, categoryId)) c.modified = now;
}

/** Nazwy powtarzać się mogą tylko w różnych gałęziach drzewka. */
const siblingNames = (lib, parentId, except) => subcategories(lib, parentId)
  .filter((c) => c !== except).map((c) => c.name);

export function addCategory(lib, { name = '', parent = null } = {}, now = Date.now()) {
  if (parent && !canNest(lib, parent)) throw new Error(t('Kategoria może mieć najwyżej {0} poziomy podkategorii.', MAX_DEPTH));
  const fallback = parent ? t('Nowa podkategoria') : t('Nowa kategoria');
  const c = {
    id: crypto.randomUUID(),
    name: uniqueName(name.trim() || fallback, siblingNames(lib, parent)),
    parent,
    created: now,
    modified: now,
    expanded: false,
  };
  lib.categories.push(c);
  touch(lib, parent, now);
  return c;
}

export function renameCategory(lib, id, name, now = Date.now()) {
  const c = category(lib, id);
  const trimmed = name.trim();
  if (!c || !trimmed || trimmed === c.name) return;
  c.name = uniqueName(trimmed, siblingNames(lib, c.parent, c));
  touch(lib, id, now);
}

/**
 * Usuwa kategorię; jej pliki trafiają na dół drzewka jako pliki bez kategorii,
 * a podkategorie razem ze swoimi plikami przechodzą poziom wyżej.
 */
export function removeCategory(lib, id) {
  const { parent } = category(lib, id);
  for (const c of subcategories(lib, id)) {
    c.name = uniqueName(c.name, siblingNames(lib, parent, category(lib, id)));
    c.parent = parent;
  }
  for (const f of lib.files) if (f.category === id) f.category = null;
  lib.categories = lib.categories.filter((c) => c.id !== id);
}

export function addFile(lib, { name, path = null, category: categoryId = null, created }, now = Date.now()) {
  const f = {
    id: crypto.randomUUID(),
    name: name ?? uniqueName(t('Bez tytułu'), lib.files.map((x) => x.name)),
    path,
    category: categoryId,
    created: created ?? now,
    draft: null,
    draftBase: null,
  };
  lib.files.push(f);
  touch(lib, categoryId, now);
  return f;
}

export function moveFile(lib, id, categoryId, now = Date.now()) {
  const f = file(lib, id);
  if (!f || f.category === categoryId) return;
  touch(lib, f.category, now);
  f.category = categoryId;
  touch(lib, categoryId, now);
}

export function removeFile(lib, id, now = Date.now()) {
  const f = file(lib, id);
  if (!f) return;
  touch(lib, f.category, now);
  lib.files = lib.files.filter((x) => x !== f);
}

export const baseName = (path) => path.split(/[\\/]/).pop();
export const stem = (name) => name.replace(/\.[^.]+$/, '');

/** Nie zmieniamy zapisu ścieżek macOS; rzeczywista wielkość liter zależy od wolumenu. */
export const fileByPath = (lib, path, platform = 'windows') =>
  lib.files.find((f) => f.path && platformPathKey(f.path, platform) === platformPathKey(path, platform));
