/** Liste de courses (fonctionnement façon Google Keep) et plats (plat → ingrédients). */

import type { ListItem } from './plan';
import { norm } from './sheet';

export interface Ingredient {
  name: string;
}

export interface Recipe {
  id: string;
  name: string;
  ingredients: Ingredient[];
}

export const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/**
 * Ajoute un article à la fin des articles à acheter (ou à la position `at`). S'il est déjà à acheter,
 * il n'est pas dupliqué (on note seulement le plat d'où il vient). Rend aussi l'id de l'article.
 */
export function addItem(list: ListItem[], name: string, from?: string, at?: number): { list: ListItem[]; id: string | null } {
  const clean = name.trim();
  if (!clean) return { list, id: null };
  const key = norm(clean);
  const existing = list.find((i) => !i.done && norm(i.name) === key);
  if (existing) {
    const next = from && !existing.from.includes(from) ? list.map((i) => (i === existing ? { ...i, from: [...i.from, from] } : i)) : list;
    return { list: next, id: existing.id };
  }
  const item: ListItem = { id: newId(), name: clean, done: false, from: from ? [from] : [] };
  const todo = list.filter((i) => !i.done);
  const done = list.filter((i) => i.done);
  const pos = at == null ? todo.length : Math.max(0, Math.min(at, todo.length));
  return { list: [...todo.slice(0, pos), item, ...todo.slice(pos), ...done], id: item.id };
}

/** Ajoute tous les ingrédients d'un plat. */
export function addRecipe(list: ListItem[], recipe: Recipe): ListItem[] {
  return recipe.ingredients.reduce((l, ing) => addItem(l, ing.name, recipe.name).list, list);
}

export function findRecipe(recipes: Recipe[], name: string): Recipe | undefined {
  const key = norm(name);
  return recipes.find((r) => norm(r.name) === key);
}

/** Déplace un article à acheter à la position `to` parmi les articles à acheter (glisser-déposer). */
export function moveItem(list: ListItem[], id: string, to: number): ListItem[] {
  const todo = list.filter((i) => !i.done);
  const from = todo.findIndex((i) => i.id === id);
  if (from < 0) return list;
  const [item] = todo.splice(from, 1);
  todo.splice(Math.max(0, Math.min(to, todo.length)), 0, item);
  return [...todo, ...list.filter((i) => i.done)];
}

/** Coche ou décoche. Un article décoché revient à la fin des articles à acheter. */
export function toggleItem(list: ListItem[], id: string): ListItem[] {
  const item = list.find((i) => i.id === id);
  if (!item) return list;
  const rest = list.filter((i) => i.id !== id);
  const updated = { ...item, done: !item.done };
  if (updated.done) return [...rest, updated];
  const todo = rest.filter((i) => !i.done);
  return [...todo, updated, ...rest.filter((i) => i.done)];
}
