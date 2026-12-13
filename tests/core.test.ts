import { describe, expect, it } from 'vitest';
import { csvUrls, parseCsv, parsePrice, parsePriceTable } from '../src/core/sheet';
import { adviseItems, basketTotal, summarizeStores } from '../src/core/plan';
import { addItem, addRecipe, insertAfter, moveItem, removeItem, todoBlocks, toggleItem, type Recipe } from '../src/core/list';
import type { ListItem } from '../src/core/plan';
import { suggest } from '../src/core/suggest';
import { DEFAULT_AISLES, OTHER, aisleOf, fullOrder, groupByAisle, guessAisle, moveAisle } from '../src/core/aisles';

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
const item = (name: string): ListItem => ({ id: name, name, done: false });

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
  it('« . » : l’article n’existe pas dans ce magasin', () => {
    const t = parsePriceTable(['"Produit","A","B","C"', '"riz","2"," . ",""', '"sel","1","",""'].join('\n'));
    expect(t.products[0]).toEqual({ name: 'riz', prices: [2, null, null], absent: [false, true, false] });
    expect(t.products[1]).toEqual({ name: 'sel', prices: [1, null, null] });
    const [b] = adviseItems(t, [item('riz')], 1, 0.3);
    expect(b).toMatchObject({ status: 'absent', notSold: true, cheapestStores: ['A'] });
    expect(adviseItems(t, [item('riz')], 2, 0.3)[0].notSold).toBeUndefined();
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
  const names = (l: ListItem[]) => l.map((i) => (i.done ? '✓' : '') + (i.parent ? '  ' : '') + i.name);
  const build = (...n: string[]) => n.reduce((acc, x) => addItem(acc, x).list, [] as ListItem[]);

  it('un plat devient une ligne suivie de ses ingrédients en sous-lignes', () => {
    let l = addItem([], 'riz').list;
    l = addRecipe(l, recipe);
    expect(names(l)).toEqual(['riz', 'Pâtes pesto', '  pâtes', '  pesto']);
    expect(l[1].dish).toBe(true);
    expect(addRecipe(l, recipe)).toBe(l); // pas deux fois le même plat
    expect(todoBlocks(l).map((b) => [b.head.name, b.children.length])).toEqual([['riz', 0], ['Pâtes pesto', 2]]);
  });

  it('cocher les ingrédients coche le plat ; décocher un ingrédient ramène le plat', () => {
    let l = addRecipe(build('riz'), recipe);
    const [, dish, pates, pesto] = l;
    l = toggleItem(l, pates.id);
    expect(names(l)).toEqual(['riz', 'Pâtes pesto', '  pesto', '✓  pâtes']);
    l = toggleItem(l, pesto.id);
    expect(names(l)).toEqual(['riz', '✓  pâtes', '✓  pesto', '✓Pâtes pesto']);
    l = toggleItem(l, pesto.id);
    expect(names(l)).toEqual(['riz', 'Pâtes pesto', '  pesto', '✓  pâtes']);
    l = toggleItem(l, dish.id);
    expect(names(l)).toEqual(['riz', '✓  pâtes', '✓Pâtes pesto', '✓  pesto']);
    l = toggleItem(l, dish.id);
    expect(names(l)).toEqual(['riz', 'Pâtes pesto', '  pâtes', '  pesto']);
  });

  it('Entrée : nouvelle ligne au bon endroit', () => {
    let l = addRecipe(build('riz', 'sel'), recipe);
    const pates = l.find((i) => i.name === 'pâtes')!;
    l = insertAfter(l, pates.id, 'x').list;
    expect(names(l)).toEqual(['riz', 'sel', 'Pâtes pesto', '  pâtes', '  ', '  pesto']);
    l = insertAfter(l, l[0].id, 'y').list;
    expect(names(l)).toEqual(['riz', '', 'sel', 'Pâtes pesto', '  pâtes', '  ', '  pesto']);
  });

  it('déplace un bloc entier et supprime un plat avec ses ingrédients', () => {
    let l = addRecipe(build('riz', 'sel'), recipe);
    const dish = l.find((i) => i.dish)!;
    l = moveItem(l, dish.id, 0);
    expect(names(l)).toEqual(['Pâtes pesto', '  pâtes', '  pesto', 'riz', 'sel']);
    expect(names(removeItem(l, dish.id))).toEqual(['riz', 'sel']);
  });

  it('coche et décoche une ligne simple', () => {
    let l = build('a', 'b', 'c');
    l = toggleItem(l, l[0].id);
    expect(names(l)).toEqual(['b', 'c', '✓a']);
    l = toggleItem(l, l[2].id);
    expect(names(l)).toEqual(['b', 'c', 'a']);
    expect(addItem(l, 'B').list).toBe(l);
  });
});

describe('suggestions', () => {
  const recipes: Recipe[] = [{ id: 'r', name: 'Pâtes pesto', ingredients: [] }];
  it('dès la première lettre, les noms qui commencent par elle d’abord', () => {
    const s = suggest('r', table, recipes);
    expect(s.items.map((x) => x.name)).toEqual(['Riz']);
    expect(suggest('p', table, recipes).items.map((x) => x.name)).toEqual(['Pâtes pesto', 'pain', 'pâtes']);
    expect(suggest('pesto', table, recipes).items.map((x) => x.name)).toEqual(['Pâtes pesto']);
  });
  it('5 suggestions au plus', () => {
    expect(suggest('e', table, recipes).items.length).toBeLessThanOrEqual(5);
  });
  it('propose de créer quand rien ne porte exactement ce nom', () => {
    expect(suggest('pât', table, recipes).canCreate).toBe(true);
    expect(suggest('pâtes', table, recipes).canCreate).toBe(false);
    expect(suggest('', table, recipes)).toEqual({ items: [], canCreate: false });
  });
});

describe('rayons', () => {
  const csv = ['Produit,Magasin A,Rayon,Magasin B', 'tofu,2,Crèmerie,3', 'Kombu,1,,', 'Truc,1,Bazar,'].join('\n');
  const t = parsePriceTable(csv);
  it('lit la colonne « Rayon » sans en faire un magasin', () => {
    expect(t.stores).toEqual(['Magasin A', 'Magasin B']);
    expect(t.products[0]).toEqual({ name: 'tofu', prices: [2, 3], aisle: 'Crèmerie' });
    expect(t.products[1].aisle).toBeUndefined();
  });
  it('devine le rayon d’après le nom', () => {
    expect(guessAisle('Oignons')).toBe('Fruits et légumes');
    expect(guessAisle('vinaigre blanc')).toBe('Entretien, maison');
    expect(guessAisle('vinaigre balsamique')).toBe('Épicerie salée');
    expect(guessAisle('beurre de cacahuète')).toBe('Épicerie sucrée');
    expect(guessAisle('beurre doux')).toBe('Crèmerie, œufs');
    expect(guessAisle('Huile d’olive')).toBe('Épicerie salée');
    expect(guessAisle('zzz')).toBeNull();
  });
  it('rayon du tableau d’abord, puis deviné, sinon « Autre »', () => {
    const order = fullOrder(DEFAULT_AISLES, t);
    expect(order.slice(-2)).toEqual(['Bazar', OTHER]);
    expect(aisleOf('TOFU', t, order)).toBe('Crèmerie, œufs');
    expect(aisleOf('banane', t, order)).toBe('Fruits et légumes');
    expect(aisleOf('Kombu', t, order)).toBe(OTHER);
  });
  it('regroupe dans l’ordre du magasin et change l’ordre', () => {
    const g = groupByAisle(['sel', 'pomme', 'pain', 'kombu'], (n) => aisleOf(n, null, DEFAULT_AISLES), fullOrder(DEFAULT_AISLES, null));
    expect(g.map((x) => x.aisle)).toEqual(['Fruits et légumes', 'Boulangerie', 'Épicerie salée', OTHER]);
    expect(moveAisle(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveAisle(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });
});

describe('export', () => {
  it('un article par ligne, précédé d’un tiret', async () => {
    const { listText } = await import('../src/core/exportList');
    expect(listText(['pâtes', ' ', 'oignons '])).toBe('- pâtes\n- oignons');
  });
});
