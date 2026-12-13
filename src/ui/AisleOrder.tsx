import { DEFAULT_AISLES, fullOrder, moveAisle, OTHER } from '../core/aisles';
import type { AppState } from '../state';
import type { Update } from './common';

/** Ordre des rayons, celui du parcours dans le magasin. */
export function AisleOrder({ state, update }: { state: AppState; update: Update }) {
  const order = fullOrder(state.aisles, state.prices).filter((a) => a !== OTHER);
  const isDefault = order.join('|') === DEFAULT_AISLES.join('|');
  return (
    <section className="card stack section">
      <span className="label">Ordre des rayons (parcours du magasin)</span>
      <ol className="aisle-order">
        {order.map((a, i) => (
          <li key={a}>
            <span className="grow">{a}</span>
            <button className="icon-btn" aria-label="Monter" disabled={i === 0} onClick={() => update((s) => ({ ...s, aisles: moveAisle(order, a, -1) }))}>
              ↑
            </button>
            <button className="icon-btn" aria-label="Descendre" disabled={i === order.length - 1} onClick={() => update((s) => ({ ...s, aisles: moveAisle(order, a, 1) }))}>
              ↓
            </button>
          </li>
        ))}
      </ol>
      {!isDefault && (
        <button className="link" onClick={() => update((s) => ({ ...s, aisles: DEFAULT_AISLES }))}>
          Remettre l’ordre habituel
        </button>
      )}
    </section>
  );
}
