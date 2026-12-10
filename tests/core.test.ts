import { describe, expect, it } from 'vitest';
import { csvUrls, parseCsv, parsePrice, parsePriceTable } from '../src/core/sheet';
import { adviseItems, basketTotal, summarizeStores } from '../src/core/plan';
import { addItem, addRecipe, moveItem, toggleItem, type Recipe } from '../src/core/list';

const CSV = [
  '"Produit / magasin ","prix au kg Magasin A ","Magasin B","magasin C",""',
  '"pâtes ","1,1","1,5","",""',
  '"Riz","","3,5","2",""',
  '"savon ","","11,30€","10",""',
  '"oeufs","","","0,4083333333",""',
  '"pain","","","",""',
  '"","51","59","43",""',
].join('\n');

const table = parsePriceTable(CSV);
const item = (name: string) => ({ id: name, name, done: false, from: [] as string[] });

describe('tableau', () => {
  it('lit les magasins, produits et prix', () => {
    expect(table.stores).toEqual(['Magasin A', 'Magasin B', 'Magasin C']);
    expect(table.products.map((p) => p.name)).toEqual(['pâtes', 'Riz', 'savon', 'oeufs', 'pain']);
    expect(table.products[2].prices).toEqual([null, 11.3, 10]);
  });
  it('saute les lignes de titre au-dessus des magasins', () => {
    const t = parsePriceTable(['"","prix au kg","",""', '"Produit","Magasin A ","Magasin B",""', '"riz","2","1,5",""'].join('\n'));
    expect(t.stores).toEqual(['Magasin A', 'Magasin B']);
    expect(t.products).toEqual([{ name: 'riz', prices: [2, 1.5] }]);
  });
  it('lit les prix français', () => {
    expect(parsePrice('11,30€')).toBe(11.3);
    expect(parsePrice(' ')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });
  it('gère les guillemets', () => {
    expect(parseCsv('"a,b","c""d"\n1,2')).toEqual([['a,b', 'c"d'], ['1', '2']]);
  });
  it('transforme le lien de partage en lien CSV', () => {
    const [a, b] = csvUrls('https://docs.google.com/spreadsheets/d/AbC-1_x/edit?usp=drivesdk#gid=42');
    expect(a).toBe('https://docs.google.com/spreadsheets/d/AbC-1_x/export?format=csv&gid=42');
    expect(b).toContain('/gviz/tq?tqx=out:csv&gid=42');
    expect(csvUrls('https://docs.google.com/spreadsheets/d/e/XYZ/pubhtml')).toEqual([
      'https://docs.google.com/spreadsheets/d/e/XYZ/pub?output=csv',
    ]);
  });
});

describe('conseils', () => {
  const list = [item('Pâtes'), item('riz'), item('savon'), item('pain'), item('tomates')];

  it('classe les magasins par coût estimé de la liste', () => {
    const s = summarizeStores(table, list);
    // A : pâtes 1,1 + riz max 3,5 + savon max 11,3 = 15,9 ; B : 1,5 + 3,5 + 11,3 = 16,3 ; C : pâtes max 1,5 + 2 + 10 = 13,5
    expect(s.map((x) => x.store)).toEqual(['Magasin C', 'Magasin A', 'Magasin B']);
    expect(s[0].estimate).toBeCloseTo(13.5);
    expect(s[0].covered).toBe(2);
    expect(s[0].priced).toBe(3);
    expect(s[0].bestCount).toBe(2);
  });

  it('marque meilleur prix, trop cher, absent et inconnu', () => {
    const a = adviseItems(table, list, 1, 0.3); // Magasin B
    const by = Object.fromEntries(a.map((x) => [x.item.name, x]));
    expect(by['Pâtes'].status).toBe('tooExpensive'); // 1,5 vs 1,1 : +36 %
    expect(by['riz'].status).toBe('tooExpensive'); // 3,5 vs 2 : +75 %
    expect(by['riz'].cheapestStores).toEqual(['Magasin C']);
    expect(by['savon'].status).toBe('ok'); // +13 %
    expect(by['pain'].status).toBe('unknown');
    expect(by['tomates'].status).toBe('unknown');
    const c = adviseItems(table, list, 2, 0.3);
    expect(c.find((x) => x.item.name === 'riz')!.status).toBe('best');
    expect(c.find((x) => x.item.name === 'Pâtes')!.status).toBe('absent');
  });

  it('applique le seuil', () => {
    const a = adviseItems(table, [item('pâtes')], 1, 0.3);
    expect(a[0].overMin).toBeCloseTo(0.3636, 3);
    expect(a[0].status).toBe('tooExpensive');
    expect(adviseItems(table, [item('pâtes')], 1, 0.5)[0].status).toBe('ok');
  });

  it('un seul magasin ne fait pas un « meilleur prix »', () => {
    expect(adviseItems(table, [item('oeufs')], 2, 0.3)[0].status).toBe('ok');
  });

  it('total du panier dans un magasin', () => {
    expect(basketTotal(adviseItems(table, [item('riz'), item('savon')], 2, 0.3))).toBeCloseTo(12);
  });
});

describe('liste', () => {
  const recipe: Recipe = { id: 'r', name: 'Pâtes pesto', ingredients: [{ name: 'pâtes' }, { name: 'pesto' }] };
  it('ajoute les ingrédients d’un plat sans doublons', () => {
    let l = addItem([], 'Pâtes').list;
    l = addRecipe(l, recipe);
    expect(l.map((i) => [i.name, i.from])).toEqual([
      ['Pâtes', ['Pâtes pesto']],
      ['pesto', ['Pâtes pesto']],
    ]);
  });
  it('ajoute à une position, avant les articles cochés', () => {
    let l = ['a', 'b', 'c'].reduce((acc, n) => addItem(acc, n).list, [] as ReturnType<typeof addItem>['list']);
    l = toggleItem(l, l[0].id);
    expect(l.map((i) => i.name)).toEqual(['b', 'c', 'a']);
    l = addItem(l, 'd', undefined, 1).list;
    expect(l.map((i) => i.name)).toEqual(['b', 'd', 'c', 'a']);
    l = toggleItem(l, l[3].id);
    expect(l.map((i) => [i.name, i.done])).toEqual([['b', false], ['d', false], ['c', false], ['a', false]]);
  });
  it('déplace un article', () => {
    const l = ['a', 'b', 'c'].reduce((acc, n) => addItem(acc, n).list, [] as ReturnType<typeof addItem>['list']);
    expect(moveItem(l, l[0].id, 2).map((i) => i.name)).toEqual(['b', 'c', 'a']);
    expect(moveItem(l, l[2].id, 0).map((i) => i.name)).toEqual(['c', 'a', 'b']);
  });
});
