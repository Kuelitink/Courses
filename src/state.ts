/** État de l'appli, gardé sur l'appareil (localStorage). */

import { useEffect, useState } from 'react';
import type { ListItem } from './core/plan';
import type { Recipe } from './core/list';
import type { PriceTable } from './core/sheet';
import { DEFAULT_AISLES } from './core/aisles';

export interface AppState {
  sheetUrl: string;
  /** Seuil « beaucoup trop cher », en fraction au-dessus du moins cher (0,3 = +30 %). */
  threshold: number;
  list: ListItem[];
  recipes: Recipe[];
  /** Dernière copie du tableau (hors ligne). */
  prices: PriceTable | null;
  pricesAt: number | null;
  /** Magasin choisi à la main (sinon le conseillé). */
  store: string | null;
  /** Écriture dans le tableau : adresse du script Apps Script (…/exec) et code secret partagé. */
  writeUrl: string;
  writeSecret: string;
  /** Version du script installé (0 = inconnue). */
  writeVersion: number;
  /** Ordre des rayons (parcours du magasin). */
  aisles: string[];
  /** Liste rangée par rayon (sinon dans l'ordre choisi à la main). */
  byAisle: boolean;
}

const KEY = 'courses:v1';

export const DEFAULT_STATE: AppState = {
  sheetUrl: '',
  threshold: 0.3,
  list: [],
  recipes: [],
  prices: null,
  pricesAt: null,
  store: null,
  writeUrl: '',
  writeSecret: '',
  writeVersion: 0,
  aisles: DEFAULT_AISLES,
  byAisle: true,
};

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    const s: AppState = raw ? { ...DEFAULT_STATE, ...(JSON.parse(raw) as Partial<AppState>) } : DEFAULT_STATE;
    return migrate(s);
  } catch {
    return DEFAULT_STATE;
  }
}

export function useAppState(): [AppState, (fn: (s: AppState) => AppState) => void] {
  const [state, setState] = useState(loadState);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* stockage plein : on garde l'état en mémoire */
    }
  }, [state]);
  return [state, setState];
}

/**
 * Anciennes versions : les articles venus d'un plat portaient `from` (noms des plats), sans ligne
 * de plat. On garde les articles tels quels (lignes simples).
 */
function migrate(s: AppState): AppState {
  return {
    ...s,
    list: s.list.map((i) => {
      const { id, name, done, dish, parent } = i;
      return { id, name, done, ...(dish ? { dish } : {}), ...(parent ? { parent } : {}) };
    }),
    recipes: s.recipes.map((r) => ({ ...r, ingredients: r.ingredients.map((g) => ({ name: g.name })) })),
  };
}
