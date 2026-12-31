import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from './library.js';

const names = (xs) => xs.map((x) => x.name);

test('sortowanie kategorii wg nazwy i dat', () => {
  const lib = L.emptyLibrary();
  const z = L.addCategory(lib, { name: 'Żaby' }, 1);
  L.addCategory(lib, { name: 'ćma' }, 2);
  L.addCategory(lib, { name: 'Zebra' }, 3);
  assert.deepEqual(names(L.subcategories(lib)), ['ćma', 'Zebra', 'Żaby']);
  lib.sort = 'created';
  assert.deepEqual(names(L.subcategories(lib)), ['Zebra', 'ćma', 'Żaby']);
  lib.sort = 'modified';
  L.addFile(lib, { name: 'a.md', category: z.id }, 9);
  assert.deepEqual(names(L.subcategories(lib)), ['Żaby', 'Zebra', 'ćma']);
});

test('usunięcie kategorii przenosi pliki na dół, wg daty utworzenia', () => {
  const lib = L.emptyLibrary();
  const c = L.addCategory(lib, { name: 'Dom' }, 1);
  L.addFile(lib, { name: 'stary', category: c.id }, 1);
  L.addFile(lib, { name: 'nowy' }, 5);
  L.addFile(lib, { name: 'środek', category: c.id }, 3);
  L.removeCategory(lib, c.id);
  assert.equal(lib.categories.length, 0);
  for (const sort of Object.keys(L.SORTS)) {
    lib.sort = sort;
    assert.deepEqual(names(L.filesIn(lib, null)), ['nowy', 'środek', 'stary']);
  }
});

test('nazwy są unikalne, a pusta nazwa nic nie zmienia', () => {
  const lib = L.emptyLibrary();
  L.addCategory(lib, { name: 'Dom' });
  const c = L.addCategory(lib, { name: 'dom' });
  assert.equal(c.name, 'dom 2');
  L.renameCategory(lib, c.id, '  ');
  assert.equal(c.name, 'dom 2');
  L.renameCategory(lib, c.id, 'Praca');
  assert.equal(c.name, 'Praca');
  assert.equal(L.addFile(lib, {}).name, 'Bez tytułu');
  assert.equal(L.addFile(lib, {}).name, 'Bez tytułu 2');
});

test('podkategorie: najwyżej 3 poziomy, liczba plików i data idą w górę', () => {
  const lib = L.emptyLibrary();
  const add = (name, parent, now) => L.addCategory(lib, { name, parent: parent?.id }, now);
  const a = add('A', null, 1);
  const b = add('B', a, 2);
  const c = add('C', b, 3);
  const d = add('D', c, 4);
  add('Z', null, 5);
  assert.throws(() => add('E', d));
  assert.equal(L.canNest(lib, c.id), true);
  assert.deepEqual(L.categoryTree(lib).map((x) => [x.category.name, x.depth]), [['A', 0], ['B', 1], ['C', 2], ['D', 3], ['Z', 0]]);
  L.addFile(lib, { name: 'x', category: d.id }, 9);
  L.addFile(lib, { name: 'y', category: b.id }, 8);
  assert.deepEqual([a, b, c, d].map((x) => L.countFiles(lib, x.id)), [2, 2, 1, 1]);
  assert.deepEqual(names(L.pathTo(lib, d.id)), ['A', 'B', 'C', 'D']);
  lib.sort = 'modified';
  assert.deepEqual(names(L.subcategories(lib)), ['A', 'Z']);
});

test('usunięcie kategorii podnosi jej podkategorie razem z plikami', () => {
  const lib = L.emptyLibrary();
  const a = L.addCategory(lib, { name: 'Dom' });
  const sub = L.addCategory(lib, { name: 'Faktury', parent: a.id });
  const same = L.addCategory(lib, { name: 'dom', parent: a.id });
  const other = L.addCategory(lib, { name: 'Faktury' });
  assert.equal(other.name, 'Faktury');
  const f = L.addFile(lib, { name: 'x', category: sub.id });
  L.removeCategory(lib, a.id);
  assert.deepEqual([sub.parent, sub.name, same.name, f.category], [null, 'Faktury 2', 'dom', sub.id]);
});

test('ten sam plik rozpoznawany mimo innego zapisu ścieżki', () => {
  const lib = L.emptyLibrary();
  const f = L.addFile(lib, { name: 'a.md', path: 'C:\\Notatki\\A.md' });
  assert.equal(L.fileByPath(lib, 'c:/notatki/a.md'), f);
});

test('porównanie ścieżek macOS zachowuje zapis wielkości liter', () => {
  const lib = L.emptyLibrary();
  const upper = L.addFile(lib, { name: 'A.md', path: '/Users/Karol/Notatki/A.md' });
  L.addFile(lib, { name: 'a.md', path: '/Users/Karol/Notatki/a.md' });
  assert.equal(L.fileByPath(lib, '/Users/Karol/Notatki/A.md', 'macos'), upper);
  assert.notEqual(L.fileByPath(lib, '/Users/Karol/Notatki/a.md', 'macos'), upper);
  assert.equal(L.fileByPath(lib, '/Users/karol/Notatki/A.md', 'macos'), undefined);
  assert.equal(L.fileByPath(lib, '/Users/Karol/Notatki/A.md', 'windows'), upper);
});
