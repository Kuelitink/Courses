import { useEffect, useState } from 'react';
import { addItem, addRecipe, newId, type Recipe } from './core/list';
import { fetchPriceTable, findProduct, norm, type PriceTable } from './core/sheet';
import { guessAisle } from './core/aisles';
import { sheetPing, sheetWrite, type PriceValue, type SheetRequest } from './core/sheetWrite';
import { ArticlesScreen } from './screens/ArticlesScreen';
import { ListScreen } from './screens/ListScreen';
import { RecipesScreen } from './screens/RecipesScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StoresScreen } from './screens/StoresScreen';
import { useAppState } from './state';

type Tab = 'list' | 'articles' | 'recipes' | 'stores' | 'settings';

const TABS: [Tab, string][] = [
  ['list', 'Liste'],
  ['articles', 'Articles'],
  ['recipes', 'Plats'],
  ['stores', 'Magasins'],
  ['settings', 'Réglages'],
];

export function App() {
  const [state, update] = useAppState();
  const [tab, setTab] = useState<Tab>(state.sheetUrl ? 'list' : 'settings');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [newDish, setNewDish] = useState<string | null>(null);

  const notify = (text: string, isError = false) => {
    setToast({ text, error: isError });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), isError ? 6000 : 2500);
  };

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

  // Prix rechargés à chaque ouverture (la dernière copie sert hors ligne) ; version du script.
  useEffect(() => {
    void reload();
    if (state.writeUrl) void sheetPing(state.writeUrl).then((v) => v && update((s) => ({ ...s, writeVersion: v })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const write = async (req: SheetRequest): Promise<string | null> => {
    try {
      await sheetWrite({ url: state.writeUrl, secret: state.writeSecret }, req);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  };

  /** « + article » : ajouté tout de suite dans l'appli, puis écrit dans le tableau. */
  const createProduct = (name: string, addToList = true) => {
    if (!name) return;
    const aisle = guessAisle(name) ?? undefined;
    update((s) => ({
      ...s,
      list: addToList ? addItem(s.list, name).list : s.list,
      prices: s.prices && !findProduct(s.prices, name) ? withProduct(s.prices, name, aisle) : s.prices,
    }));
    if (!state.writeUrl) {
      notify(`« ${name} » ajouté à l’appli. Pour l’écrire dans le tableau, installe le script (Réglages).`, true);
      return;
    }
    void write({ action: 'addProduct', product: name, aisle }).then((err) =>
      err ? notify(`« ${name} » n’a pas été ajouté au tableau : ${err}`, true) : notify(`« ${name} » ajouté au tableau.`),
    );
  };

  /** « + plat » : nouveau plat, ouvert dans l'onglet Plats pour saisir ses ingrédients. */
  const createDish = (name: string) => {
    const r: Recipe = { id: newId(), name, ingredients: [] };
    update((s) => ({ ...s, recipes: [r, ...s.recipes] }));
    setNewDish(r.id);
    setTab('recipes');
  };

  /** Prix et rayon d'un article (rayon : `undefined` = inchangé). */
  const savePrices = async (product: string, prices: Record<string, PriceValue>, aisle?: string) => {
    if (Object.keys(prices).length) {
      const err = await write({ action: 'setPrices', product, prices });
      if (err) return err;
      update((s) => ({ ...s, prices: s.prices ? withPrices(s.prices, product, prices) : s.prices }));
    }
    if (aisle !== undefined) {
      const err = await saveAisles({ [product]: aisle }, false);
      if (err) return err;
    }
    notify('Enregistré dans le tableau.');
    return null;
  };

  /** Rayons de plusieurs articles ('' = effacer). */
  const saveAisles = async (aisles: Record<string, string>, say = true) => {
    const err = await write({ action: 'setAisles', aisles });
    if (!err) {
      const key = new Map(Object.entries(aisles).map(([k, v]) => [norm(k), v]));
      update((s) => ({
        ...s,
        prices: s.prices && {
          ...s.prices,
          products: s.prices.products.map((p) => {
            if (!key.has(norm(p.name))) return p;
            const a = key.get(norm(p.name))!;
            const { aisle: _old, ...rest } = p;
            return a ? { ...rest, aisle: a } : rest;
          }),
        },
      }));
      if (say) notify(`Rayons enregistrés (${Object.keys(aisles).length}).`);
    }
    return err;
  };

  /** Renomme l'article dans le tableau, puis dans la liste et les plats. */
  const renameProduct = async (product: string, newName: string) => {
    const err = await write({ action: 'renameProduct', product, newName });
    if (!err) {
      const same = (n: string) => norm(n) === norm(product);
      update((s) => ({
        ...s,
        prices: s.prices && { ...s.prices, products: s.prices.products.map((p) => (same(p.name) ? { ...p, name: newName } : p)) },
        list: s.list.map((i) => (!i.dish && same(i.name) ? { ...i, name: newName } : i)),
        recipes: s.recipes.map((r) => ({ ...r, ingredients: r.ingredients.map((g) => (same(g.name) ? { name: newName } : g)) })),
      }));
      notify(`Renommé en « ${newName} ».`);
    }
    return err;
  };

  /** Supprime la ligne de l'article dans le tableau (la liste et les plats ne changent pas). */
  const deleteProduct = async (product: string) => {
    const err = await write({ action: 'deleteProduct', product });
    if (!err) {
      update((s) => ({ ...s, prices: s.prices && { ...s.prices, products: s.prices.products.filter((p) => norm(p.name) !== norm(product)) } }));
      notify(`« ${product} » supprimé du tableau.`);
    }
    return err;
  };

  return (
    <div className="app">
      {tab === 'list' && (
        <ListScreen state={state} update={update} goStores={() => setTab('stores')} onCreateProduct={createProduct} onCreateDish={createDish} />
      )}
      {tab === 'articles' && (
        <ArticlesScreen
          state={state}
          update={update}
          onSave={savePrices}
          onSaveAisles={saveAisles}
          onCreateProduct={createProduct}
          onRename={renameProduct}
          onDelete={deleteProduct}
          goSettings={() => setTab('settings')}
        />
      )}
      {tab === 'recipes' && (
        <RecipesScreen
          key={newDish ?? 'plats'}
          state={state}
          update={update}
          openFirst={newDish}
          onCreateProduct={createProduct}
          onCreated={(r) => {
            setNewDish(null);
            update((s) => ({ ...s, list: addRecipe(s.list, r) }));
            setTab('list');
          }}
        />
      )}
      {tab === 'stores' && <StoresScreen state={state} update={update} goList={() => setTab('list')} />}
      {tab === 'settings' && <SettingsScreen state={state} update={update} reload={reload} loading={loading} error={error} />}
      {toast ? (
        <p className={toast.error ? 'banner banner--error' : 'banner'} onClick={() => setToast(null)}>
          {toast.text}
        </p>
      ) : (
        error &&
        tab !== 'settings' && (
          <p className="banner" onClick={() => setTab('settings')}>
            Prix non rechargés ({error}). {state.prices ? 'Dernière copie utilisée.' : ''}
          </p>
        )
      )}
      <nav className="tabs">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'tab tab--on' : 'tab'}
            onClick={() => {
              if (id !== 'recipes') setNewDish(null);
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** Copie locale du tableau avec un nouvel article sans prix. */
function withProduct(t: PriceTable, name: string, aisle?: string): PriceTable {
  return { ...t, products: [...t.products, { name, prices: t.stores.map(() => null), ...(aisle ? { aisle } : {}) }] };
}

/** Copie locale du tableau avec les prix modifiés ('.' = absent du magasin). */
function withPrices(t: PriceTable, product: string, prices: Record<string, PriceValue>): PriceTable {
  const target = findProduct(t, product);
  return {
    ...t,
    products: t.products.map((p) => {
      if (p !== target) return p;
      const has = (i: number) => t.stores[i] in prices;
      const val = (i: number) => prices[t.stores[i]];
      const absent = t.stores.map((_, i) => (has(i) ? val(i) === '.' : !!p.absent?.[i]));
      return {
        ...p,
        prices: p.prices.map((v, i) => (has(i) ? (typeof val(i) === 'number' ? (val(i) as number) : null) : v)),
        ...(absent.some(Boolean) ? { absent } : { absent: undefined }),
      };
    }),
  };
}
