/**
 * Rayons : ceux du tableau (colonne des rayons, à gauche des articles), dans l'ordre du tableau.
 * Un article hors du tableau va dans « Autre », à la fin.
 */

import { norm, type PriceTable, type Product } from './sheet';

export const OTHER = 'Autre';
/** Rayon donné dans le tableau aux articles créés depuis l'appli. */
export const NEW_AISLE = 'À classer';

/** Rayons dans l'ordre du tableau, « Autre » en dernier. */
export function aisleOrder(table: PriceTable | null): string[] {
  const out: string[] = [];
  for (const p of table?.products ?? []) if (p.aisle && !out.includes(p.aisle)) out.push(p.aisle);
  return [...out, OTHER];
}

/** Place dans le parcours : rang de la ligne dans le tableau (hors tableau : à la fin). */
export function shelfRank(name: string, table: PriceTable | null): number {
  const key = norm(name);
  const i = table?.products.findIndex((p) => norm(p.name) === key) ?? -1;
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}

/** Trie dans l'ordre du tableau (tri stable : les articles inconnus gardent leur ordre). */
export function sortByShelf<T>(items: T[], rank: (x: T) => number): T[] {
  return items
    .map((x, i) => ({ x, i, r: rank(x) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((o) => o.x);
}

/** Articles du tableau regroupés par rayon, dans l'ordre du tableau. */
export function groupByAisle(products: Product[], table: PriceTable | null): { aisle: string; items: Product[] }[] {
  const order = aisleOrder(table);
  const map = new Map<string, Product[]>();
  for (const p of products) {
    const a = p.aisle ?? OTHER;
    map.set(a, [...(map.get(a) ?? []), p]);
  }
  return order.filter((a) => map.has(a)).map((a) => ({ aisle: a, items: sortByShelf(map.get(a)!, (p) => shelfRank(p.name, table)) }));
}
