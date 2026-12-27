import { describe, expect, it } from 'vitest';
import { appsScriptSource } from '../src/core/appsScript';

/** Faux tableur Google : une grille de textes, comme `getDisplayValues`. */
function fakeSheet(rows: string[][]) {
  const grid = rows.map((r) => [...r]);
  const sheet = {
    getDataRange: () => ({ getDisplayValues: () => grid.map((r) => [...r]) }),
    insertRowAfter: (n: number) => grid.splice(n, 0, Array(grid[0].length).fill('')),
    deleteRow: (n: number) => grid.splice(n - 1, 1),
    getRange: (r: number, c: number) => ({ setValue: (v: unknown) => (grid[r - 1][c - 1] = String(v)) }),
  };
  return { grid, sheet };
}

function run(rows: string[][], body: object) {
  const { grid, sheet } = fakeSheet(rows);
  const env = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheets: () => [sheet] }) },
    ContentService: { createTextOutput: (t: string) => ({ setMimeType: () => t }), MimeType: { JSON: 'json' } },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  };
  const doPost = new Function(...Object.keys(env), `${appsScriptSource('s3cret')}\nreturn doPost;`)(...Object.values(env));
  const out = JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }));
  return { out, grid };
}

const ROWS = [
  ['', 'prix au kg', '', ''],
  ['Produit / magasin ', 'Magasin A ', 'Magasin B', ''],
  ['pâtes ', '1,1', '', ''],
  ['Riz', '', '3,5', ''],
  ['', '51', '59', ''],
];

describe('script du tableau', () => {
  it('refuse un mauvais code secret', () => {
    expect(run(ROWS, { secret: 'x', action: 'addProduct', product: 'sel' }).out).toEqual({ ok: false, error: 'Code secret incorrect' });
  });
  it('ajoute un article après le dernier, avant la ligne de totaux', () => {
    const { out, grid } = run(ROWS, { secret: 's3cret', action: 'addProduct', product: ' sel ' });
    expect(out).toEqual({ ok: true });
    expect(grid.map((r) => r[0])).toEqual(['', 'Produit / magasin ', 'pâtes ', 'Riz', 'sel', '']);
    expect(run(ROWS, { secret: 's3cret', action: 'addProduct', product: 'PATES' }).out).toEqual({ ok: true, existed: true });
  });
  it('modifie et efface des prix', () => {
    const { out, grid } = run(ROWS, { secret: 's3cret', action: 'setPrices', product: 'Pâtes', prices: { 'Magasin B': 1.25, 'magasin a': null } });
    expect(out).toEqual({ ok: true });
    expect(grid[2]).toEqual(['pâtes ', '', '1.25', '']);
    expect(run(ROWS, { secret: 's3cret', action: 'setPrices', product: 'riz', prices: { 'Magasin A': '.' } }).grid[3]).toEqual(['Riz', '.', '3,5', '']);
  });
  it('renomme un article (sans créer de doublon)', () => {
    const { out, grid } = run(ROWS, { secret: 's3cret', action: 'renameProduct', product: 'riz', newName: 'Riz basmati' });
    expect(out).toEqual({ ok: true });
    expect(grid[3]).toEqual(['Riz basmati', '', '3,5', '']);
    expect(run(ROWS, { secret: 's3cret', action: 'renameProduct', product: 'riz', newName: 'Pâtes' }).out.error).toBe('« Pâtes » existe déjà');
  });
  it('supprime la ligne d’un article', () => {
    const { out, grid } = run(ROWS, { secret: 's3cret', action: 'deleteProduct', product: 'PÂTES' });
    expect(out).toEqual({ ok: true });
    expect(grid.map((r) => r[0])).toEqual(['', 'Produit / magasin ', 'Riz', '']);
  });
  it('tableau avec rayons en 1re colonne : articles en 2e', () => {
    const R = [
      ['', '', 'prix au kg', ''],
      ['', 'Produit / magasin', 'Magasin A', 'Magasin B'],
      ['fruits', 'oignons', '2', ''],
      ['', 'banane', '', ''],
      ['laitage', 'yaourt', '', '2'],
      ['', '', '35', '47'],
    ];
    let g = run(R, { secret: 's3cret', action: 'setPrices', product: 'banane', prices: { 'Magasin B': 1.5 } }).grid;
    expect(g[3]).toEqual(['', 'banane', '', '1.5']);
    // Nouvel article : à la fin, rayon « À classer » ; le suivant reste dans ce rayon.
    g = run(R, { secret: 's3cret', action: 'addProduct', product: 'tofu' }).grid;
    expect(g[5]).toEqual(['À classer', 'tofu', '', '']);
    expect(g[6]).toEqual(['', '', '35', '47']);
    const R2 = [...R.slice(0, 5), ['À classer', 'tofu', '', ''], R[5]];
    expect(run(R2, { secret: 's3cret', action: 'addProduct', product: 'miso' }).grid[6]).toEqual(['', 'miso', '', '']);
    // Supprimer la 1re ligne d'un rayon : le nom du rayon passe à la suivante.
    g = run(R, { secret: 's3cret', action: 'deleteProduct', product: 'oignons' }).grid;
    expect(g[2]).toEqual(['fruits', 'banane', '', '']);
    expect(run(R, { secret: 's3cret', action: 'renameProduct', product: 'yaourt', newName: 'skyr' }).grid[4][1]).toBe('skyr');
  });
  it('signale un article ou un magasin inconnu', () => {
    expect(run(ROWS, { secret: 's3cret', action: 'setPrices', product: 'sel', prices: {} }).out.error).toBe('Article introuvable : sel');
    expect(run(ROWS, { secret: 's3cret', action: 'setPrices', product: 'riz', prices: { Lidl: 1 } }).out.error).toBe('Magasin introuvable : Lidl');
  });
});
