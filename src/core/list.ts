/**
 * Liste de courses (fonctionnement Google Keep) et plats (plat → ingrédients).
 *
 * Un plat ajouté à la liste est une ligne « plat » suivie de ses ingrédients en sous-lignes
 * (`parent` = id de la ligne du plat), comme les sous-tâches de Keep. Ordre du tableau `list` :
 * les articles à acheter (chaque ligne principale suivie de ses sous-lignes), puis le panier
 * (articles cochés). `normalize` rétablit cet ordre après chaque opération.
 */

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

/** À acheter : lignes principales suivies de leurs sous-lignes ; puis le panier. */
export function normalize(list: ListItem[]): ListItem[] {
  const todo = list.filter((i) => !i.done);
  const done = list.filter((i) => i.done);
  const todoIds = new Set(todo.map((i) => i.id));
  const isHead = (i: ListItem) => !i.parent || !todoIds.has(i.parent);
  const out: ListItem[] = [];
  for (const h of todo.filter(isHead)) out.push(h, ...todo.filter((c) => c.parent === h.id));
  return [...out, ...done];
}

/** Blocs à acheter : une ligne principale et ses sous-lignes (pour l'affichage et le déplacement). */
export function todoBlocks(list: ListItem[]): { head: ListItem; children: ListItem[] }[] {
  const n = normalize(list).filter((i) => !i.done);
  const ids = new Set(n.map((i) => i.id));
  return n.filter((i) => !i.parent || !ids.has(i.parent)).map((head) => ({ head, children: n.filter((c) => c.parent === head.id) }));
}

/** Ajoute un article (ligne principale) à la fin des articles à acheter, sans doublon. */
export function addItem(list: ListItem[], name: string): { list: ListItem[]; id: string | null } {
  const clean = name.trim();
  if (!clean) return { list, id: null };
  const existing = list.find((i) => !i.done && !i.parent && !i.dish && norm(i.name) === norm(clean));
  if (existing) return { list, id: existing.id };
  const item: ListItem = { id: newId(), name: clean, done: false };
  return { list: normalize([...list.filter((i) => !i.done), item, ...list.filter((i) => i.done)]), id: item.id };
}

/** Ajoute un plat : sa ligne, puis ses ingrédients en sous-lignes. Pas de doublon du plat. */
export function addRecipe(list: ListItem[], recipe: Recipe): ListItem[] {
  if (list.some((i) => !i.done && i.dish && norm(i.name) === norm(recipe.name))) return list;
  const head: ListItem = { id: newId(), name: recipe.name, done: false, dish: true };
  const children: ListItem[] = recipe.ingredients
    .filter((g) => g.name.trim())
    .map((g) => ({ id: newId(), name: g.name.trim(), done: false, parent: head.id }));
  return normalize([...list.filter((i) => !i.done), head, ...children, ...list.filter((i) => i.done)]);
}

/**
 * Nouvelle ligne vide juste après `afterId` (Entrée dans Keep) : sous-ligne du même plat si
 * `afterId` est une sous-ligne ou un plat, sinon ligne principale après le bloc.
 */
export function insertAfter(list: ListItem[], afterId: string, id = newId()): { list: ListItem[]; id: string } {
  const after = list.find((i) => i.id === afterId);
  if (!after) return { list, id };
  const parent = after.dish ? after.id : after.parent;
  const item: ListItem = { id, name: '', done: false, ...(parent ? { parent } : {}) };
  const n = normalize(list);
  let pos = n.findIndex((i) => i.id === afterId) + 1;
  if (!parent) while (pos < n.length && !n[pos].done && n[pos].parent === after.id) pos++;
  return { list: normalize([...n.slice(0, pos), item, ...n.slice(pos)]), id };
}

/** Supprime une ligne ; supprimer un plat supprime aussi ses sous-lignes. */
export function removeItem(list: ListItem[], id: string): ListItem[] {
  const item = list.find((i) => i.id === id);
  if (!item) return list;
  return list.filter((i) => i.id !== id && !(item.dish && i.parent === id));
}

/** Déplace un bloc (ligne principale et ses sous-lignes) à la position `to` parmi les blocs. */
export function moveItem(list: ListItem[], id: string, to: number): ListItem[] {
  const blocks = todoBlocks(list);
  const from = blocks.findIndex((b) => b.head.id === id);
  if (from < 0) return list;
  const [b] = blocks.splice(from, 1);
  blocks.splice(Math.max(0, Math.min(to, blocks.length)), 0, b);
  return [...blocks.flatMap((x) => [x.head, ...x.children]), ...list.filter((i) => i.done)];
}

/**
 * Coche ou décoche (comme Keep) :
 * - cocher un plat coche ses ingrédients ; quand tous ses ingrédients sont cochés, le plat l'est aussi ;
 * - décocher un ingrédient dont le plat est coché ramène aussi la ligne du plat ;
 * - un article coché va à la fin du panier, un article décoché à la fin de sa liste (ou de son plat).
 */
export function toggleItem(list: ListItem[], id: string): ListItem[] {
  const item = list.find((i) => i.id === id);
  if (!item) return list;
  const done = !item.done;
  if (item.dish) {
    const group = new Set([id, ...list.filter((i) => i.parent === id && i.done === item.done).map((i) => i.id)]);
    const moved = list.filter((i) => group.has(i.id)).map((i) => ({ ...i, done }));
    const rest = list.filter((i) => !group.has(i.id));
    return done ? normalize([...rest, ...moved]) : normalize([...rest.filter((i) => !i.done), ...moved, ...rest.filter((i) => i.done)]);
  }
  const updated = { ...item, done };
  let rest = list.filter((i) => i.id !== id);
  if (done) {
    let next = [...rest, updated];
    const parent = item.parent ? next.find((i) => i.id === item.parent) : undefined;
    if (parent && !parent.done && next.filter((i) => i.parent === parent.id).every((i) => i.done)) {
      next = [...next.filter((i) => i.id !== parent.id), { ...parent, done: true }];
    }
    return normalize(next);
  }
  const parent = item.parent ? rest.find((i) => i.id === item.parent) : undefined;
  if (parent?.done) {
    rest = rest.filter((i) => i.id !== parent.id);
    return normalize([...rest.filter((i) => !i.done), { ...parent, done: false }, updated, ...rest.filter((i) => i.done)]);
  }
  return normalize([...rest.filter((i) => !i.done), updated, ...rest.filter((i) => i.done)]);
}

export function findRecipe(recipes: Recipe[], name: string): Recipe | undefined {
  const key = norm(name);
  return recipes.find((r) => norm(r.name) === key);
}
