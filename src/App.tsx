import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { adviseItems, summarizeStores, type ItemAdvice, type ListItem } from './core/plan';
import { addItem, addRecipe, findRecipe, moveItem, newId, toggleItem, type Recipe } from './core/list';
import { fetchPriceTable, norm, type PriceTable } from './core/sheet';
import { useAppState, type AppState } from './state';
import { BUILD_NUMBER, isNative } from './native/platform';
import { latestApk, RELEASES_PAGE, type ApkRelease } from './native/update';

type Tab = 'list' | 'stores' | 'recipes' | 'settings';
type Update = (fn: (s: AppState) => AppState) => void;

const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const pct = (x: number) => `+${Math.round(x * 100)} %`;

export function App() {
  const [state, update] = useAppState();
  const [tab, setTab] = useState<Tab>(state.sheetUrl ? 'list' : 'settings');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async (url = state.sheetUrl) => {
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const prices = await fetchPriceTable(url);
      update((s) => ({ ...s, prices, pricesAt: Date.now() }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  // Prix rechargés à chaque ouverture (la dernière copie sert hors ligne).
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="app">
      {tab === 'list' && <ListScreen state={state} update={update} goStores={() => setTab('stores')} />}
      {tab === 'stores' && <StoresScreen state={state} update={update} goList={() => setTab('list')} />}
      {tab === 'recipes' && <RecipesScreen state={state} update={update} />}
      {tab === 'settings' && <SettingsScreen state={state} update={update} reload={reload} loading={loading} error={error} />}
      {error && tab !== 'settings' && (
        <p className="banner" onClick={() => setTab('settings')}>
          Prix non rechargés ({error}). {state.prices ? 'Dernière copie utilisée.' : ''}
        </p>
      )}
      <nav className="tabs">
        {(
          [
            ['list', 'Liste'],
            ['stores', 'Magasins'],
            ['recipes', 'Plats'],
            ['settings', 'Réglages'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className={tab === id ? 'tab tab--on' : 'tab'} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** Magasin affiché : celui choisi à la main s'il existe encore, sinon le conseillé. */
function useStore(state: AppState) {
  return useMemo(() => {
    const table = state.prices;
    if (!table) return { table, ranking: [], index: -1 };
    const ranking = summarizeStores(table, state.list);
    const picked = state.store ? table.stores.indexOf(state.store) : -1;
    return { table, ranking, index: picked >= 0 ? picked : (ranking[0]?.index ?? -1) };
  }, [state.prices, state.list, state.store]);
}

/* --- Liste (fonctionnement Google Keep, lignes en cartes) ------------------ */

function ListScreen({ state, update, goStores }: { state: AppState; update: Update; goStores: () => void }) {
  const { table, ranking, index } = useStore(state);
  const advice = useMemo(
    () => (index >= 0 ? adviseItems(table, state.list, index, state.threshold) : adviseItems(null, state.list, 0, state.threshold)),
    [table, state.list, index, state.threshold],
  );
  const storeName = table && index >= 0 ? table.stores[index] : null;
  const picked = !!state.store && storeName !== ranking[0]?.store;
  const todo = advice.filter((a) => !a.item.done);
  const done = advice.filter((a) => a.item.done);
  const [showDone, setShowDone] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const setList = (fn: (l: ListItem[]) => ListItem[]) => update((s) => ({ ...s, list: fn(s.list) }));

  const [focusNew, setFocusNew] = useState(false);
  useEffect(() => {
    if (focusNew) {
      newRef.current?.focus();
      setFocusNew(false);
    }
  }, [focusNew]);

  /** Valide la ligne « Élément de liste » : un plat ajoute ses ingrédients. */
  const commitDraft = (name = draft, recipe?: Recipe, keepFocus = true) => {
    const r = recipe ?? findRecipe(state.recipes, name);
    if (r) setList((l) => addRecipe(l, r));
    else if (name.trim()) setList((l) => addItem(l, name).list);
    setDraft('');
    if (keepFocus) setFocusNew(true);
  };

  const drag = useLongPressDrag(
    todo.map((a) => a.item.id),
    (id, to) => setList((l) => moveItem(l, id, to)),
  );
  const suggestions = useMemo(() => suggest(draft, state.prices, state.recipes), [draft, state.prices, state.recipes]);

  return (
    <>
      <header className="header">
        <h1 className="title">Courses</h1>
        {storeName && todo.length > 0 && (
          <button className="store-box" onClick={goStores}>
            <span className="store-box__label">{picked ? 'Magasin choisi' : 'Magasin conseillé'}</span>
            <span className="store-box__name">{storeName}</span>
          </button>
        )}
      </header>

      <div className="cards" ref={drag.containerRef}>
        {todo.map((a, i) => (
          <TodoCard
            key={a.item.id}
            a={a}
            storeName={storeName}
            editing={editId === a.item.id}
            dragStyle={drag.styleFor(a.item.id)}
            onPointerDown={(e) => drag.press(e, a.item.id)}
            onEdit={() => !drag.justDropped() && setEditId(a.item.id)}
            onStopEdit={() => {
              setEditId((x) => (x === a.item.id ? null : x));
              if (!a.item.name.trim()) setList((l) => l.filter((x) => x.id !== a.item.id));
            }}
            onRename={(name) => setList((l) => l.map((x) => (x.id === a.item.id ? { ...x, name } : x)))}
            onEnter={() => {
              // Comme Keep : Entrée ouvre une ligne vide juste en dessous.
              const id = newId();
              setList((l) => {
                const t = l.filter((x) => !x.done);
                const pos = t.findIndex((x) => x.id === a.item.id) + 1;
                return [...t.slice(0, pos), { id, name: '', done: false, from: [] }, ...t.slice(pos), ...l.filter((x) => x.done)];
              });
              setEditId(id);
            }}
            onBackspaceEmpty={() => {
              setList((l) => l.filter((x) => x.id !== a.item.id));
              if (i > 0) setEditId(todo[i - 1].item.id);
              else setFocusNew(true);
            }}
            onToggle={() => setList((l) => toggleItem(l, a.item.id))}
            onDelete={() => setList((l) => l.filter((x) => x.id !== a.item.id))}
          />
        ))}

        <label className="card-new">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <circle cx="13" cy="13" r="12" fill="currentColor" />
            <path d="M13 7v12M7 13h12" stroke="var(--bg)" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <input
            ref={newRef}
            className="card-input"
            placeholder="Élément de liste"
            value={draft}
            enterKeyHint="next"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDraft();
              }
            }}
            onBlur={() => draft.trim() && commitDraft(draft, undefined, false)}
          />
        </label>
        {suggestions.length > 0 && (
          <div className="suggest">
            {suggestions.map((s) => (
              <button
                key={(s.recipe ? 'r:' : 'p:') + s.name}
                className="suggest__row"
                // mousedown : avant le blur du champ, qui validerait le texte tapé.
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitDraft(s.name, s.recipe);
                }}
              >
                {s.recipe && <span className="tag">plat</span>}
                {s.name}
                {s.recipe && <span className="muted"> · {s.recipe.ingredients.map((g) => g.name).join(', ')}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {done.length > 0 && (
        <section className="basket">
          <button className="basket__toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
            <svg className={showDone ? 'chev chev--open' : 'chev'} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="basket__text">
              Dans le panier ({done.length}){showDone ? '' : ` : ${done.map((a) => a.item.name).join(', ')}`}
            </span>
          </button>
          {showDone && (
            <div className="cards">
              {done.map((a) => (
                <div key={a.item.id} className="card card--done">
                  <button className="tick tick--on" aria-label="Décocher" onClick={() => setList((l) => toggleItem(l, a.item.id))}>
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                      <path d="M2 7l3.5 3.5L12 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  <span className="card__name">{a.item.name}</span>
                  <button className="icon-btn" aria-label="Supprimer" onClick={() => setList((l) => l.filter((x) => x.id !== a.item.id))}>
                    ×
                  </button>
                </div>
              ))}
              <button className="link" onClick={() => setList((l) => l.filter((i) => !i.done))}>
                Vider le panier
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function TodoCard(props: {
  a: ItemAdvice;
  storeName: string | null;
  editing: boolean;
  dragStyle: React.CSSProperties | undefined;
  onPointerDown: (e: React.PointerEvent) => void;
  onEdit: () => void;
  onStopEdit: () => void;
  onRename: (name: string) => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { a, storeName } = props;
  const show = !!storeName && !!a.item.name.trim();
  const elsewhere = a.cheapestStores.join(', ');
  const from = a.item.from.length ? a.item.from.join(', ') : null;
  return (
    <div className={`card${props.editing ? ' card--edit' : ''}`} data-row={a.item.id} style={props.dragStyle} onPointerDown={props.onPointerDown}>
      <button className="tick" aria-label="Cocher" onClick={props.onToggle} />
      <div className="card__body">
        {props.editing ? (
          <input
            autoFocus
            className="card-input"
            value={a.item.name}
            enterKeyHint="next"
            onBlur={props.onStopEdit}
            onChange={(e) => props.onRename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                props.onEnter();
              } else if (e.key === 'Backspace' && !a.item.name) {
                e.preventDefault();
                props.onBackspaceEmpty();
              }
            }}
          />
        ) : (
          <button className="card__name" onClick={props.onEdit}>
            {a.item.name}
          </button>
        )}
        {show && a.status === 'best' && (
          <span className="chip chip--best">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 1v8M2.5 5.5L6 9l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Le moins cher
          </span>
        )}
        {show && a.status === 'tooExpensive' && (
          <span className="chip chip--bad">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Pas ici · {elsewhere} {euro.format(a.minPrice!)}
          </span>
        )}
        {show && a.status === 'absent' && (
          <span className="card__note">
            Pas de prix ici · {elsewhere} {euro.format(a.minPrice!)}
          </span>
        )}
        {from && <span className="card__note">{from}</span>}
      </div>
      {props.editing ? (
        <button className="icon-btn" aria-label="Supprimer" onMouseDown={(e) => e.preventDefault()} onClick={props.onDelete}>
          ×
        </button>
      ) : (
        show &&
        a.price != null && <span className={a.status === 'tooExpensive' ? 'card__price card__price--bad' : 'card__price'}>{euro.format(a.price)}</span>
      )}
    </div>
  );
}

/**
 * Déplacer un article par appui long (comme Keep) : après 350 ms sans bouger, la carte suit le doigt
 * et les autres s'écartent ; un mouvement avant ce délai laisse défiler la page.
 */
function useLongPressDrag(ids: string[], onDrop: (id: string, to: number) => void) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; from: number; dy: number; to: number; height: number; mids: number[] } | null>(null);
  const dropped = useRef(0);

  const press = (e: React.PointerEvent, id: string) => {
    if ((e.target as HTMLElement).closest('.tick, .icon-btn, input')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let started = false;
    let current: { from: number; mids: number[] } | null = null;
    const timer = window.setTimeout(() => {
      const rows = Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []);
      const from = ids.indexOf(id);
      if (from < 0 || !rows[from]) return cleanup();
      started = true;
      const rects = rows.map((r) => r.getBoundingClientRect());
      current = { from, mids: rects.map((r) => r.top + r.height / 2) };
      navigator.vibrate?.(15);
      setDrag({ id, from, dy: 0, to: from, height: rects[from].height + 8, mids: current.mids });
    }, 350);
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cleanup();
        return;
      }
      const dy = ev.clientY - y0;
      const c = current!;
      const center = c.mids[c.from] + dy;
      const to = Math.max(0, Math.min(ids.length - 1, c.mids.filter((m, i) => i !== c.from && m < center).length));
      setDrag((d) => (d ? { ...d, dy, to } : d));
    };
    // Pendant le geste, la page ne défile pas.
    const block = (ev: TouchEvent) => started && ev.cancelable && ev.preventDefault();
    const up = () => {
      if (started) {
        dropped.current = Date.now();
        setDrag((d) => {
          if (d && d.to !== d.from) onDrop(d.id, d.to);
          return null;
        });
      }
      cleanup();
    };
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchmove', block);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchmove', block, { passive: false });
  };

  const styleFor = (id: string): React.CSSProperties | undefined => {
    if (!drag) return undefined;
    const i = ids.indexOf(id);
    if (id === drag.id) return { transform: `translateY(${drag.dy}px) scale(1.02)`, zIndex: 2, position: 'relative', boxShadow: '0 10px 24px rgba(43,42,38,0.22)' };
    let shift = 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -drag.height;
    if (drag.from > drag.to && i < drag.from && i >= drag.to) shift = drag.height;
    return { transform: shift ? `translateY(${shift}px)` : undefined, transition: 'transform 120ms' };
  };

  /** Vrai juste après un déplacement : le relâchement ne doit pas ouvrir l'édition. */
  const justDropped = () => Date.now() - dropped.current < 300;

  return { containerRef, press, styleFor, justDropped, dragging: !!drag };
}

function suggest(q: string, table: PriceTable | null, recipes: Recipe[]): { name: string; recipe?: Recipe }[] {
  const key = norm(q);
  if (!key) return [];
  const dishes = recipes.filter((r) => norm(r.name).includes(key)).map((r) => ({ name: r.name, recipe: r }));
  const products = (table?.products ?? []).filter((p) => norm(p.name).includes(key)).map((p) => ({ name: p.name }));
  return [...dishes, ...products].slice(0, 6);
}

/* --- Magasins ------------------------------------------------------------- */

function StoresScreen({ state, update, goList }: { state: AppState; update: Update; goList: () => void }) {
  const { table, ranking, index } = useStore(state);
  if (!table) return <NoPrices />;
  const priced = ranking[0]?.priced ?? 0;
  return (
    <>
      <header className="header">
        <h1 className="title">Magasins</h1>
      </header>
      {!priced ? (
        <p className="empty">Ajoute des articles du tableau à ta liste pour comparer les magasins.</p>
      ) : (
        <>
          <p className="hint">
            Coût estimé de ta liste dans chaque magasin (un kilo ou une unité par article). Un article sans prix dans un magasin y compte au prix le plus haut
            ailleurs, puisqu’il faudra l’acheter dans un autre magasin.
          </p>
          <div className="stack">
            {ranking.map((r, i) => {
              const advice = adviseItems(table, state.list.filter((x) => !x.done), r.index, state.threshold);
              const bad = advice.filter((a) => a.status === 'tooExpensive').length;
              return (
                <button
                  key={r.store}
                  className={`card rank${r.index === index ? ' rank--on' : ''}`}
                  onClick={() => {
                    update((s) => ({ ...s, store: i === 0 ? null : r.store }));
                    goList();
                  }}
                >
                  <span className="rank__pos">{i === 0 ? '★' : i + 1}</span>
                  <span className="rank__body">
                    <strong>{r.store}</strong>
                    <span className="muted">
                      {r.covered}/{r.priced} articles · {r.bestCount} au meilleur prix{bad ? ` · ${bad} trop cher${bad > 1 ? 's' : ''}` : ''}
                    </span>
                  </span>
                  <span className="rank__total">≈ {euro.format(r.estimate)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function NoPrices() {
  return <p className="empty">Pas encore de prix. Colle le lien de ton tableau Google Sheets dans Réglages.</p>;
}

/* --- Plats ---------------------------------------------------------------- */

function RecipesScreen({ state, update }: { state: AppState; update: Update }) {
  const [openId, setOpenId] = useState<string | null>(null);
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
      <p className="hint">Tape le nom d’un plat dans la liste : ses ingrédients s’ajoutent tout seuls.</p>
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
                    setRecipe(r.id, (x) => ({ ...x, name: x.name.trim(), ingredients: x.ingredients.filter((g) => g.name.trim()) }));
                    setOpenId(null);
                  }}
                >
                  OK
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

/* --- Réglages ------------------------------------------------------------- */

function SettingsScreen({
  state,
  update,
  reload,
  loading,
  error,
}: {
  state: AppState;
  update: Update;
  reload: (url?: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}) {
  const [url, setUrl] = useState(state.sheetUrl);
  const [apk, setApk] = useState<ApkRelease | null>(null);
  const [checking, setChecking] = useState(false);
  const [upToDate, setUpToDate] = useState<string | null>(null);
  const checkUpdate = async () => {
    setChecking(true);
    setUpToDate(null);
    const r = await latestApk();
    setChecking(false);
    if (!r) setUpToDate('Impossible de vérifier (pas de réseau ?)');
    else if (r.build > BUILD_NUMBER) setApk(r);
    else setUpToDate(`Tu as la dernière version (n°${BUILD_NUMBER}).`);
  };
  // Vérification discrète à l'ouverture des réglages.
  useEffect(() => {
    if (!isNative || !BUILD_NUMBER) return;
    let cancelled = false;
    void latestApk().then((r) => !cancelled && r && r.build > BUILD_NUMBER && setApk(r));
    return () => {
      cancelled = true;
    };
  }, []);

  const t = state.prices;
  return (
    <>
      <header className="header">
        <h1 className="title">Réglages</h1>
      </header>

      <section className="card stack">
        <label className="label" htmlFor="sheet">
          Lien du tableau Google Sheets
        </label>
        <input id="sheet" className="field" placeholder="https://docs.google.com/spreadsheets/d/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <p className="hint">Partage du tableau : « Tous les utilisateurs disposant du lien » en lecture. Une ligne par produit, une colonne par magasin.</p>
        <div className="row">
          <button
            className="pill pill--sm pill--ink"
            disabled={loading || !url.trim()}
            onClick={() => {
              update((s) => ({ ...s, sheetUrl: url.trim() }));
              void reload(url.trim());
            }}
          >
            {loading ? 'Chargement…' : 'Charger les prix'}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {t && (
          <p className="hint">
            {t.products.length} produits, {t.stores.length} magasins ({t.stores.join(', ')}).
            {state.pricesAt && ` Mis à jour le ${new Date(state.pricesAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.`}
          </p>
        )}
      </section>

      <section className="card stack section">
        <label className="label" htmlFor="seuil">
          « Beaucoup trop cher » à partir de {pct(state.threshold)} par rapport au moins cher
        </label>
        <input
          id="seuil"
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(state.threshold * 100)}
          onChange={(e) => update((s) => ({ ...s, threshold: Number(e.target.value) / 100 }))}
        />
      </section>

      <section className="card stack section">
        <span className="label">Mise à jour</span>
        <p className="hint" style={{ margin: 0 }}>
          Courses v0.3{BUILD_NUMBER ? ` · version n°${BUILD_NUMBER}` : ''}
        </p>
        {apk ? (
          <a className="pill pill--sm pill--pop update-btn" href={apk.url} target="_blank" rel="noopener">
            Télécharger la version n°{apk.build}
          </a>
        ) : (
          <div className="row">
            <button className="pill pill--sm pill--ink" disabled={checking} onClick={() => void checkUpdate()}>
              {checking ? 'Vérification…' : 'Rechercher une mise à jour'}
            </button>
          </div>
        )}
        {upToDate && <p className="hint" style={{ margin: 0 }}>{upToDate}</p>}
        <a className="hint" href={RELEASES_PAGE} target="_blank" rel="noopener">
          Toutes les versions
        </a>
      </section>

      <section className="section hint">
        <p>
          {num.format(state.list.length)} article{state.list.length > 1 ? 's' : ''} dans la liste, {num.format(state.recipes.length)} plat{state.recipes.length > 1 ? 's' : ''}.
        </p>
      </section>
    </>
  );
}
