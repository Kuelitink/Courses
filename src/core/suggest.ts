/** Suggestions pendant la saisie : plats et articles, dès la première lettre. */

import type { Recipe } from './list';
import { norm, type PriceTable } from './sheet';

export interface Suggestions {
  items: { name: string; recipe?: Recipe }[];
  /** Rien ne porte exactement ce nom : proposer « + article » et « + plat ». */
  canCreate: boolean;
}

/** 5 au plus par défaut : la liste ne doit pas passer sous le clavier. */
export function suggest(q: string, table: PriceTable | null, recipes: Recipe[], max = 5): Suggestions {
  const key = norm(q);
  if (!key) return { items: [], canCreate: false };
  // Rang : nom qui commence par le texte, puis mot qui commence par le texte, puis le contient.
  const rank = (name: string) => {
    const n = norm(name);
    if (n.startsWith(key)) return 0;
    if (n.split(' ').some((w) => w.startsWith(key))) return 1;
    return n.includes(key) ? 2 : -1;
  };
  const scored = [
    ...recipes.map((r) => ({ name: r.name, recipe: r, rank: rank(r.name), dish: 0 })),
    ...(table?.products ?? []).map((p) => ({ name: p.name, recipe: undefined, rank: rank(p.name), dish: 1 })),
  ].filter((x) => x.rank >= 0);
  scored.sort((a, b) => a.rank - b.rank || a.dish - b.dish || a.name.localeCompare(b.name, 'fr'));
  const exact = scored.some((x) => norm(x.name) === key);
  return { items: scored.slice(0, max).map(({ name, recipe }) => (recipe ? { name, recipe } : { name })), canCreate: !exact };
}
