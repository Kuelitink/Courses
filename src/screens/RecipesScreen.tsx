import { useState } from 'react';
import { addRecipe, newId, type Recipe } from '../core/list';
import type { AppState } from '../state';
import type { Update } from '../ui/common';

export function RecipesScreen({
  state,
  update,
  openFirst,
  onCreated,
}: {
  state: AppState;
  update: Update;
  /** Plat à ouvrir tout de suite (créé par « + plat » dans la liste). */
  openFirst: string | null;
  /** Fermeture de ce plat : l'ajouter à la liste et y revenir. */
  onCreated: (r: Recipe) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(openFirst);
  const [added, setAdded] = useState<string | null>(null);
  const setRecipe = (id: string, fn: (r: Recipe) => Recipe) => update((s) => ({ ...s, recipes: s.recipes.map((r) => (r.id === id ? fn(r) : r)) }));
  const products = state.prices?.products.map((p) => p.name) ?? [];

  return (
    <>
      <header className="header">
        <h1 className="title">Plats</h1>
        <button
          className="pill pill--pop"
          onClick={() => {
            const r: Recipe = { id: newId(), name: 'Nouveau plat', ingredients: [] };
            update((s) => ({ ...s, recipes: [r, ...s.recipes] }));
            setOpenId(r.id);
          }}
        >
          + Plat
        </button>
      </header>
      <p className="hint">Tape le nom d’un plat dans la liste : il s’ajoute avec ses ingrédients en dessous.</p>
      {!state.recipes.length && <p className="empty">Aucun plat.</p>}
      <datalist id="products">
        {products.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <div className="stack">
        {state.recipes.map((r) =>
          openId === r.id ? (
            <div key={r.id} className="card recipe recipe--open">
              <input className="field field--title" value={r.name} onChange={(e) => setRecipe(r.id, (x) => ({ ...x, name: e.target.value }))} />
              {r.ingredients.map((ing, i) => (
                <div key={i} className="ing">
                  <input
                    className="field"
                    list="products"
                    placeholder="Ingrédient"
                    autoFocus={!ing.name}
                    value={ing.name}
                    onChange={(e) =>
                      setRecipe(r.id, (x) => ({ ...x, ingredients: x.ingredients.map((g, j) => (j === i ? { ...g, name: e.target.value } : g)) }))
                    }
                  />
                  <button
                    className="icon-btn"
                    aria-label="Retirer"
                    onClick={() => setRecipe(r.id, (x) => ({ ...x, ingredients: x.ingredients.filter((_, j) => j !== i) }))}
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="row">
                <button className="pill pill--sm" onClick={() => setRecipe(r.id, (x) => ({ ...x, ingredients: [...x.ingredients, { name: '' }] }))}>
                  + Ingrédient
                </button>
                <span className="grow" />
                <button
                  className="link link--danger"
                  onClick={() => {
                    if (confirm(`Supprimer « ${r.name} » ?`)) update((s) => ({ ...s, recipes: s.recipes.filter((x) => x.id !== r.id) }));
                  }}
                >
                  Supprimer
                </button>
                <button
                  className="pill pill--sm pill--ink"
                  onClick={() => {
                    const clean = { ...r, name: r.name.trim() || 'Plat', ingredients: r.ingredients.filter((g) => g.name.trim()) };
                    setRecipe(r.id, () => clean);
                    setOpenId(null);
                    if (r.id === openFirst) onCreated(clean);
                  }}
                >
                  {r.id === openFirst ? 'OK, ajouter à la liste' : 'OK'}
                </button>
              </div>
            </div>
          ) : (
            <div key={r.id} className="card recipe">
              <button className="recipe__body" onClick={() => setOpenId(r.id)}>
                <strong>{r.name}</strong>
                <span className="muted">{r.ingredients.map((g) => g.name).join(', ') || 'Aucun ingrédient'}</span>
              </button>
              <button
                className="pill pill--sm"
                onClick={() => {
                  update((s) => ({ ...s, list: addRecipe(s.list, r) }));
                  setAdded(r.id);
                  setTimeout(() => setAdded((x) => (x === r.id ? null : x)), 1500);
                }}
              >
                {added === r.id ? 'Ajouté ✓' : '+ Liste'}
              </button>
            </div>
          ),
        )}
      </div>
    </>
  );
}
