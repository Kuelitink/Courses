import { describe, expect, it } from 'vitest';
import { appsScriptSource } from '../src/core/appsScript';

/** Faux tableur Google : une grille de textes, comme `getDisplayValues`. */
function fakeSheet(rows: string[][]) {
  const grid = rows.map((r) => [...r]);
  const sheet = {
    getDataRange: () => ({ getDisplayValues: () => grid.map((r) => [...r]) }),
    insertRowAfter: (n: number) => grid.splice(n, 0, Array(grid[0].length).fill('')),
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
  });
  it('signale un article ou un magasin inconnu', () => {
    expect(run(ROWS, { secret: 's3cret', action: 'setPrices', product: 'sel', prices: {} }).out.error).toBe('Article introuvable : sel');
    expect(run(ROWS, { secret: 's3cret', action: 'setPrices', product: 'riz', prices: { Lidl: 1 } }).out.error).toBe('Magasin introuvable : Lidl');
  });
});
