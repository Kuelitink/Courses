/**
 * Choix du magasin et conseils par article.
 *
 * Coût de la liste dans un magasin : Σ prix (un kilo ou une unité par article, sans quantités). Quand le magasin n'a pas de prix pour un
 * article, on compte le prix le plus haut des autres magasins (un article absent oblige à l'acheter
 * ailleurs : un magasin qui n'a que la moitié de la liste ne doit pas passer devant). Le magasin
 * conseillé est celui dont ce coût est le plus bas ; à égalité, celui qui a le plus d'articles au
 * meilleur prix.
 *
 * Pour un magasin donné, chaque article est :
 * - `best` : au prix le plus bas de tous les magasins (au moins 2 magasins comparés) → en stock ;
 * - `ok` : un peu plus cher que le moins cher, mais sous le seuil ;
 * - `tooExpensive` : plus de `seuil` au-dessus du moins cher → à ne pas acheter ici ;
 * - `absent` : pas de prix dans ce magasin (inconnu, ou « . » : l'article n'y existe pas), mais ailleurs ;
 * - `unknown` : aucun prix (absent du tableau).
 */

import { findProduct, type PriceTable } from './sheet';

export interface ListItem {
  id: string;
  name: string;
  done: boolean;
  /** Ligne d'un plat (ses ingrédients sont les lignes dont `parent` est son id). */
  dish?: boolean;
  /** Id de la ligne du plat, pour un ingrédient. */
  parent?: string;
}

export type Status = 'best' | 'ok' | 'tooExpensive' | 'absent' | 'unknown';

export interface ItemAdvice {
  item: ListItem;
  status: Status;
  /** Prix dans le magasin étudié. */
  price: number | null;
  /** Prix le plus bas tous magasins confondus, et où. */
  minPrice: number | null;
  cheapestStores: string[];
  /** L'article n'existe pas dans le magasin étudié (« . » dans le tableau). */
  notSold?: boolean;
  /** Écart au moins cher, en fraction (0,4 = +40 %). */
  overMin: number;
}

export interface StoreSummary {
  store: string;
  index: number;
  /** Coût estimé de toute la liste (prix le plus haut ailleurs pour les articles sans prix ici). */
  estimate: number;
  /** Articles ayant un prix dans ce magasin / articles ayant un prix quelque part. */
  covered: number;
  priced: number;
  /** Articles au meilleur prix ici. */
  bestCount: number;
}

const EPS = 1e-9;

function pricesOf(table: PriceTable, name: string): (number | null)[] | null {
  return findProduct(table, name)?.prices ?? null;
}

export function summarizeStores(table: PriceTable, items: ListItem[]): StoreSummary[] {
  const todo = items.filter((i) => !i.done && !i.dish);
  const rows = todo
    .map((item) => ({ item, prices: pricesOf(table, item.name) }))
    .filter((r): r is { item: ListItem; prices: (number | null)[] } => !!r.prices && r.prices.some((p) => p != null));

  const summaries = table.stores.map((store, index) => {
    let estimate = 0;
    let covered = 0;
    let bestCount = 0;
    for (const { prices } of rows) {
      const known = prices.filter((p): p is number => p != null);
      const min = Math.min(...known);
      const max = Math.max(...known);
      const p = prices[index];
      if (p != null) {
        covered++;
        if (known.length > 1 && p <= min + EPS) bestCount++;
        estimate += p;
      } else {
        estimate += max;
      }
    }
    return { store, index, estimate, covered, priced: rows.length, bestCount };
  });

  return summaries.sort((a, b) => a.estimate - b.estimate || b.bestCount - a.bestCount || b.covered - a.covered);
}

export function adviseItems(table: PriceTable | null, items: ListItem[], storeIndex: number, threshold: number): ItemAdvice[] {
  return items.map((item) => {
    const prices = table && !item.dish ? pricesOf(table, item.name) : null;
    const known = (prices ?? []).map((p, i) => ({ p, i })).filter((x): x is { p: number; i: number } => x.p != null);
    if (!table || !prices || !known.length) {
      return { item, status: 'unknown', price: null, minPrice: null, cheapestStores: [], overMin: 0 };
    }
    const minPrice = Math.min(...known.map((x) => x.p));
    const cheapestStores = known.filter((x) => x.p <= minPrice + EPS).map((x) => table.stores[x.i]);
    const price = prices[storeIndex] ?? null;
    if (price == null) {
      const notSold = !!findProduct(table, item.name)?.absent?.[storeIndex];
      return { item, status: 'absent', price, minPrice, cheapestStores, overMin: 0, ...(notSold ? { notSold } : {}) };
    }
    const overMin = price / minPrice - 1;
    let status: Status;
    if (overMin <= EPS) status = known.length > 1 ? 'best' : 'ok';
    else status = overMin > threshold + EPS ? 'tooExpensive' : 'ok';
    return { item, status, price, minPrice, cheapestStores, overMin };
  });
}

/** Coût estimé de ce qui s'achète dans ce magasin (articles `best` et `ok`). */
export function basketTotal(advice: ItemAdvice[]): number {
  return advice
    .filter((a) => !a.item.done && (a.status === 'best' || a.status === 'ok') && a.price != null)
    .reduce((sum, a) => sum + a.price!, 0);
}
