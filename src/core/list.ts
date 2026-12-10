/** Liste de courses et plats (plat → ingrédients). */

import type { ListItem } from './plan';
import { norm } from './sheet';

export interface Ingredient {
  name: string;
  /** Kilos (ou unités) pour le plat. */
  qty: number;
}

export interface Recipe {
  id: string;
  name: string;
  ingredients: Ingredient[];
}

export const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Ajoute un article ; s'il est déjà dans la liste (non coché), additionne la quantité. */
export function addItem(list: ListItem[], name: string, qty = 1, from?: string): ListItem[] {
  const clean = name.trim();
  if (!clean) return list;
  const key = norm(clean);
  const existing = list.find((i) => !i.done && norm(i.name) === key);
  if (existing) {
    return list.map((i) =>
      i === existing
        ? { ...i, qty: round(i.qty + qty), from: from && !i.from.includes(from) ? [...i.from, from] : i.from }
        : i,
    );
  }
  return [...list, { id: newId(), name: clean, qty, done: false, from: from ? [from] : [] }];
}

/** Ajoute tous les ingrédients d'un plat (× nombre de fois). */
export function addRecipe(list: ListItem[], recipe: Recipe, times = 1): ListItem[] {
  return recipe.ingredients.reduce((l, ing) => addItem(l, ing.name, round(ing.qty * times), recipe.name), list);
}

export function findRecipe(recipes: Recipe[], name: string): Recipe | undefined {
  const key = norm(name);
  return recipes.find((r) => norm(r.name) === key);
}

const round = (n: number): number => Math.round(n * 1000) / 1000;
