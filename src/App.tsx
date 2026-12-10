import { useEffect, useMemo, useState } from 'react';
import { adviseItems, basketTotal, summarizeStores, type ItemAdvice, type ListItem } from './core/plan';
import { addItem, addRecipe, findRecipe, newId, type Recipe } from './core/list';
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
      {tab === 'list' && <ListScreen state={state} update={update} />}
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

/* --- Liste ---------------------------------------------------------------- */

function ListScreen({ state, update }: { state: AppState; update: Update }) {
  const { table, ranking, index } = useStore(state);
  const advice = useMemo(
    () => (index >= 0 ? adviseItems(table, state.list, index, state.threshold) : adviseItems(null, state.list, 0, state.threshold)),
    [table, state.list, index, state.threshold],
  );
  const storeName = table && index >= 0 ? table.stores[index] : null;
  const best = ranking[0];
  const todo = advice.filter((a) => !a.item.done);
  const done = advice.filter((a) => a.item.done);
  const setItems = (fn: (l: ListItem[]) => ListItem[]) => update((s) => ({ ...s, list: fn(s.list) }));

  return (
    <>
      <header className="header">
        <h1 className="title">Courses</h1>
      </header>

      <AddBox state={state} update={update} />

      {storeName && todo.length > 0 && (
        <div className="card store-card">
          <div className="store-card__head">
            <span className="muted">{state.store && storeName !== best?.store ? 'Magasin choisi' : 'Magasin conseillé'}</span>
            <strong className="store-name">{storeName}</strong>
            <span className="muted">≈ {euro.format(basketTotal(advice))} ici</span>
          </div>
          <div className="chips">
            {ranking.map((r, i) => (
              <button
                key={r.store}
                className={r.index === index ? 'chip chip--on' : 'chip'}
                onClick={() => update((s) => ({ ...s, store: i === 0 ? null : r.store }))}
              >
                {i === 0 ? '★ ' : ''}
                {r.store}
              </button>
            ))}
          </div>
          <Legend />
        </div>
      )}

      {!state.list.length && <p className="empty">Liste vide. Tape un produit ou le nom d’un plat.</p>}

      <div className="stack">
        {todo.map((a) => (
          <ItemRow key={a.item.id} a={a} storeName={storeName} setItems={setItems} />
        ))}
      </div>

      {done.length > 0 && (
        <section className="section">
          <div className="title-row">
            <p className="section-label">Dans le panier ({done.length})</p>
            <button className="link" onClick={() => setItems((l) => l.filter((i) => !i.done))}>
              Retirer
            </button>
          </div>
          <div className="stack">
            {done.map((a) => (
              <ItemRow key={a.item.id} a={a} storeName={storeName} setItems={setItems} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Legend() {
  return (
    <p className="legend">
      <span className="dot dot--best" /> moins cher ici : prends du stock <span className="dot dot--bad" /> trop cher ici
    </p>
  );
}

function ItemRow({ a, storeName, setItems }: { a: ItemAdvice; storeName: string | null; setItems: (fn: (l: ListItem[]) => ListItem[]) => void }) {
  const { item } = a;
  const patch = (p: Partial<ListItem>) => setItems((l) => l.map((i) => (i.id === item.id ? { ...i, ...p } : i)));
  const elsewhere = a.cheapestStores.join(', ');
  let note: string | null = null;
  if (!item.done && storeName) {
    if (a.status === 'best') note = `Meilleur prix (${euro.format(a.price!)}) : prends du stock`;
    else if (a.status === 'ok') note = `${euro.format(a.price!)}${a.overMin > 0 ? ` · ${pct(a.overMin)} vs ${elsewhere}` : ''}`;
    else if (a.status === 'tooExpensive') note = `Trop cher ici (${euro.format(a.price!)}, ${pct(a.overMin)}) : n’achète pas, ${elsewhere} à ${euro.format(a.minPrice!)}`;
    else if (a.status === 'absent') note = `Pas de prix ici · ${elsewhere} à ${euro.format(a.minPrice!)}`;
    else note = 'Pas dans le tableau des prix';
  }
  const tone = item.done ? '' : a.status === 'best' ? ' item--best' : a.status === 'tooExpensive' ? ' item--bad' : a.status === 'absent' ? ' item--away' : '';
  return (
    <div className={`item${tone}${item.done ? ' item--done' : ''}`}>
      <button className={item.done ? 'box box--on' : 'box'} aria-label="Dans le panier" onClick={() => patch({ done: !item.done })}>
        {item.done ? '✓' : ''}
      </button>
      <div className="item__body">
        <div className="item__name">{item.name}</div>
        {note && <div className="item__note">{note}</div>}
        {item.from.length > 0 && <div className="item__from">pour {item.from.join(', ')}</div>}
      </div>
      <input
        className="qty"
        type="number"
        inputMode="decimal"
        min={0}
        step={0.1}
        aria-label="Quantité (kg ou unités)"
        value={item.qty}
        onChange={(e) => patch({ qty: Math.max(0, Number(e.target.value) || 0) })}
      />
      <button className="icon-btn" aria-label="Supprimer" onClick={() => setItems((l) => l.filter((i) => i.id !== item.id))}>
        ×
      </button>
    </div>
  );
}

/** Saisie avec suggestions : produits du tableau et plats. Un plat ajoute ses ingrédients. */
function AddBox({ state, update }: { state: AppState; update: Update }) {
  const [q, setQ] = useState('');
  const suggestions = useMemo(() => suggest(q, state.prices, state.recipes), [q, state.prices, state.recipes]);

  const add = (name: string, recipe?: Recipe) => {
    const r = recipe ?? findRecipe(state.recipes, name);
    update((s) => ({ ...s, list: r ? addRecipe(s.list, r) : addItem(s.list, name) }));
    setQ('');
  };

  return (
    <div className="add">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) add(q);
        }}
      >
        <input className="field" placeholder="Ajouter un produit ou un plat…" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="done" />
      </form>
      {suggestions.length > 0 && (
        <div className="suggest">
          {suggestions.map((s) => (
            <button key={(s.recipe ? 'r:' : 'p:') + s.name} className="suggest__row" onClick={() => add(s.name, s.recipe)}>
              {s.recipe && <span className="tag">plat</span>}
              {s.name}
              {s.recipe && <span className="muted"> · {s.recipe.ingredients.length} ingrédients</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function suggest(q: string, table: PriceTable | null, recipes: Recipe[]): { name: string; recipe?: Recipe }[] {
  const key = norm(q);
  if (!key) return [];
  const dishes = recipes.filter((r) => norm(r.name).includes(key)).map((r) => ({ name: r.name, recipe: r }));
  const products = (table?.products ?? []).filter((p) => norm(p.name).includes(key)).map((p) => ({ name: p.name }));
  return [...dishes, ...products].slice(0, 8);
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
            Coût estimé de ta liste dans chaque magasin (prix × quantité). Un article sans prix dans un magasin y compte au prix le plus haut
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
      <p className="hint">Tape le nom d’un plat dans la liste : ses ingrédients s’ajoutent tout seuls. Quantités en kg (ou unités, comme dans le tableau).</p>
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
                  <input
                    className="qty"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.05}
                    aria-label="Quantité"
                    value={ing.qty}
                    onChange={(e) =>
                      setRecipe(r.id, (x) => ({
                        ...x,
                        ingredients: x.ingredients.map((g, j) => (j === i ? { ...g, qty: Math.max(0, Number(e.target.value) || 0) } : g)),
                      }))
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
                <button className="pill pill--sm" onClick={() => setRecipe(r.id, (x) => ({ ...x, ingredients: [...x.ingredients, { name: '', qty: 1 }] }))}>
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

      <section className="section hint">
        <p>Courses v0.1{isNative && BUILD_NUMBER ? ` · appli Android n°${BUILD_NUMBER}` : ''}</p>
        {apk && (
          <p>
            <a href={apk.url} target="_blank" rel="noopener">
              Nouvelle version (n°{apk.build}) : télécharger l’APK
            </a>
          </p>
        )}
        <p>
          <a href={RELEASES_PAGE} target="_blank" rel="noopener">
            Page des versions
          </a>
        </p>
        <p>
          {num.format(state.list.length)} articles dans la liste, {num.format(state.recipes.length)} plats.
        </p>
      </section>
    </>
  );
}
