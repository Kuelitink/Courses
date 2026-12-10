import { useEffect, useMemo, useRef, useState } from 'react';
import { addRecipe, newId, type Recipe } from '../core/list';
import { norm } from '../core/sheet';
import { suggest } from '../core/suggest';
import type { AppState } from '../state';
import type { Update } from '../ui/common';

export function RecipesScreen({
  state,
  update,
  openFirst,
  onCreated,
  onCreateProduct,
}: {
  state: AppState;
  update: Update;
  /** Plat à ouvrir tout de suite (créé par « + plat » dans la liste). */
  openFirst: string | null;
  /** Fermeture de ce plat : l'ajouter à la liste et y revenir. */
  onCreated: (r: Recipe) => void;
  /** « + article » : nouvel article dans le tableau (pas dans la liste). */
  onCreateProduct: (name: string, addToList: boolean) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(openFirst);
  const [added, setAdded] = useState<string | null>(null);
  const setRecipe = (id: string, r: Recipe) => update((s) => ({ ...s, recipes: s.recipes.map((x) => (x.id === id ? r : x)) }));

  return (
    <>
      <header className="header">
        <h1 className="title">Plats</h1>
        <button
          className="pill pill--pop"
          onClick={() => {
            const r: Recipe = { id: newId(), name: '', ingredients: [] };
            update((s) => ({ ...s, recipes: [r, ...s.recipes] }));
            setOpenId(r.id);
          }}
        >
          + Plat
        </button>
      </header>
      <p className="hint">Tape le nom d’un plat dans la liste : il s’ajoute avec ses ingrédients en dessous.</p>
      {!state.recipes.length && <p className="empty">Aucun plat.</p>}
      <div className="stack">
        {state.recipes.map((r) =>
          openId === r.id ? (
            <RecipeEditor
              key={r.id}
              recipe={r}
              state={state}
              isNew={r.id === openFirst}
              onChange={(x) => setRecipe(r.id, x)}
              onCreateProduct={(name) => onCreateProduct(name, false)}
              onDelete={() => {
                if (confirm(`Supprimer « ${r.name || 'ce plat'} » ?`)) update((s) => ({ ...s, recipes: s.recipes.filter((x) => x.id !== r.id) }));
              }}
              onDone={(x) => {
                setOpenId(null);
                if (r.id === openFirst) onCreated(x);
              }}
            />
          ) : (
            <div key={r.id} className="card recipe">
              <button className="recipe__body" onClick={() => setOpenId(r.id)}>
                <strong>{r.name || 'Plat'}</strong>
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

type Ing = { id: string; name: string };

/**
 * Plat ouvert, saisi comme la liste de courses : une carte par ingrédient, édition sur place,
 * Entrée ouvre la ligne suivante, Retour arrière sur une ligne vide la supprime, et la ligne
 * « Ingrédient » propose les articles du tableau (ou « + article »).
 */
function RecipeEditor({
  recipe,
  state,
  isNew,
  onChange,
  onCreateProduct,
  onDelete,
  onDone,
}: {
  recipe: Recipe;
  state: AppState;
  isNew: boolean;
  onChange: (r: Recipe) => void;
  onCreateProduct: (name: string) => void;
  onDelete: () => void;
  onDone: (r: Recipe) => void;
}) {
  const [name, setName] = useState(recipe.name);
  const [ings, setIngs] = useState<Ing[]>(() => recipe.ingredients.filter((g) => g.name.trim()).map((g) => ({ id: newId(), name: g.name })));
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const [focusNew, setFocusNew] = useState(isNew && !!recipe.name);

  const clean = (): Recipe => ({
    ...recipe,
    name: name.trim() || 'Plat',
    ingredients: ings.filter((g) => g.name.trim()).map((g) => ({ name: g.name.trim() })),
  });

  // Chaque modification est gardée tout de suite (changer d'onglet ne perd rien).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    onChange({ ...clean(), name: name.trim() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, ings]);

  useEffect(() => {
    if (focusNew) {
      newRef.current?.focus();
      setFocusNew(false);
    }
  }, [focusNew]);

  const has = (n: string) => ings.some((g) => norm(g.name) === norm(n));
  const sugg = useMemo(() => {
    const s = suggest(draft, state.prices, [], 5 + ings.length);
    return { items: s.items.filter((x) => !has(x.name)).slice(0, 5), canCreate: s.canCreate && !has(draft) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, state.prices, ings]);

  const addIng = (n: string) => {
    if (n.trim() && !has(n)) setIngs((l) => [...l, { id: newId(), name: n.trim() }]);
    setDraft('');
  };

  return (
    <div className="recipe-edit">
      <div className="cards">
        <div className="card card--dish">
          <span className="tag">plat</span>
          <input
            className="card-input card-input--title"
            placeholder="Nom du plat"
            autoFocus={!recipe.name}
            value={name}
            enterKeyHint="next"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setFocusNew(true);
              }
            }}
          />
        </div>

        {ings.map((g, i) => {
          const editing = editId === g.id;
          return (
            <div key={g.id} className={`card card--child${editing ? ' card--edit' : ''}`}>
              <span className="dot" aria-hidden="true" />
              <div className="card__body">
                {editing ? (
                  <input
                    autoFocus
                    className="card-input"
                    value={g.name}
                    enterKeyHint="next"
                    onChange={(e) => setIngs((l) => l.map((x) => (x.id === g.id ? { ...x, name: e.target.value } : x)))}
                    onBlur={() => {
                      setEditId((x) => (x === g.id ? null : x));
                      setIngs((l) => l.filter((x) => x.id !== g.id || x.name.trim()));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const id = newId();
                        setIngs((l) => {
                          const j = l.findIndex((x) => x.id === g.id);
                          return [...l.slice(0, j + 1), { id, name: '' }, ...l.slice(j + 1)];
                        });
                        setEditId(id);
                      } else if (e.key === 'Backspace' && !g.name) {
                        e.preventDefault();
                        setIngs((l) => l.filter((x) => x.id !== g.id));
                        if (i > 0) setEditId(ings[i - 1].id);
                        else {
                          setEditId(null);
                          setFocusNew(true);
                        }
                      }
                    }}
                  />
                ) : (
                  <button className="card__name" onClick={() => setEditId(g.id)}>
                    {g.name}
                  </button>
                )}
              </div>
              {editing && (
                <button
                  className="icon-btn"
                  aria-label="Retirer"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setIngs((l) => l.filter((x) => x.id !== g.id));
                    setEditId(null);
                  }}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}

        <label className="card-new card--child">
          <svg width="22" height="22" viewBox="0 0 26 26" aria-hidden="true">
            <circle cx="13" cy="13" r="12" fill="currentColor" />
            <path d="M13 7v12M7 13h12" stroke="var(--bg)" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <input
            ref={newRef}
            className="card-input"
            placeholder="Ingrédient"
            value={draft}
            enterKeyHint="next"
            autoCapitalize="none"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addIng(draft);
              }
            }}
            onBlur={() => draft.trim() && addIng(draft)}
          />
        </label>
        {(sugg.items.length > 0 || sugg.canCreate) && (
          <div className="suggest card--child">
            {sugg.items.map((s) => (
              <button
                key={s.name}
                className="suggest__row"
                // mousedown : avant le blur du champ, qui validerait le texte tapé.
                onMouseDown={(e) => {
                  e.preventDefault();
                  addIng(s.name);
                }}
              >
                {s.name}
              </button>
            ))}
            {sugg.canCreate && (
              <div className="suggest__create">
                <button
                  className="create create--item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const n = draft.trim();
                    onCreateProduct(n);
                    addIng(n);
                  }}
                >
                  + article « {draft.trim()} »
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="row recipe-edit__actions">
        <button className="link link--danger" onClick={onDelete}>
          Supprimer le plat
        </button>
        <span className="grow" />
        <button
          className="pill pill--sm pill--ink"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const pending = draft.trim() && !has(draft) ? [...ings, { id: newId(), name: draft.trim() }] : ings;
            const r = { ...clean(), ingredients: pending.filter((g) => g.name.trim()).map((g) => ({ name: g.name.trim() })) };
            onChange(r);
            onDone(r);
          }}
        >
          {isNew ? 'OK, ajouter à la liste' : 'OK'}
        </button>
      </div>
    </div>
  );
}
