/** Petits outils partagés par les écrans. */

import { useMemo } from 'react';
import { summarizeStores } from '../core/plan';
import type { AppState } from '../state';

export type Update = (fn: (s: AppState) => AppState) => void;

export const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
export const pct = (x: number) => `+${Math.round(x * 100)} %`;

/** Magasin affiché : celui choisi à la main s'il existe encore, sinon le conseillé. */
export function useStore(state: AppState) {
  return useMemo(() => {
    const table = state.prices;
    if (!table) return { table, ranking: [], index: -1 };
    const ranking = summarizeStores(table, state.list);
    const picked = state.store ? table.stores.indexOf(state.store) : -1;
    return { table, ranking, index: picked >= 0 ? picked : (ranking[0]?.index ?? -1) };
  }, [state.prices, state.list, state.store]);
}
