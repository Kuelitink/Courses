import { useMemo, useState } from 'react';
import { aisleOf, fullOrder, groupByAisle, guessAisle, OTHER, canonicalAisle } from '../core/aisles';
import { SCRIPT_VERSION } from '../core/appsScript';
import { AisleOrder } from '../ui/AisleOrder';
import { norm, type Product } from '../core/sheet';
import type { PriceValue } from '../core/sheetWrite';
import { suggest } from '../core/suggest';
import type { AppState } from '../state';
import { euro, type Update } from '../ui/common';

/** Onglet Articles : chercher un article et modifier ses prix, écrits dans le tableau. */
export function ArticlesScreen({
  state,
  update,
  onSave,
  onSaveAisles,
  onCreateProduct,
  onRename,
  onDelete,
  goSettings,
}: {
  state: AppState;
  update: Update;
  /** Enregistre les prix modifiés (`null` = effacer) ; rend une erreur éventuelle. */
  onSave: (product: string, prices: Record<string, PriceValue>, aisle?: string) => Promise<string | null>;
  /** Rayons de plusieurs articles. */
  onSaveAisles: (aisles: Record<string, string>) => Promise<string | null>;
  onCreateProduct: (name: string, addToList: boolean) => void;
  onRename: (product: string, newName: string) => Promise<string | null>;
  onDelete: (product: string) => Promise<string | null>;
  goSettings: () => void;
}) {
  const table = state.prices;
  const [q, setQ] = useState('');
  const [openName, setOpenName] = useState<string | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [showOrder, setShowOrder] = useState(false);
  const order = useMemo(() => fullOrder(state.aisles, table), [state.aisles, table]);
  const products = useMemo(() => {
    if (!table) return [];
    const list = q.trim()
      ? suggest(q, table, [], 200)
          .items.map((x) => table.products.find((p) => p.name === x.name)!)
          .filter(Boolean)
      : [...table.products].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return onlyMissing ? list.filter((p) => missing(p) > 0) : list;
  }, [table, q, onlyMissing]);
  // Sans recherche : rangés par rayon, dans l'ordre du magasin.
  const groups = useMemo(
    () => (q.trim() ? [{ aisle: '', items: products }] : groupByAisle(products, (p) => aisleOf(p.name, table, order), order)),
    [products, q, table, order],
  );
  const exact = !!table?.products.some((p) => norm(p.name) === norm(q));
  const noAisle = table?.products.filter((p) => !p.aisle) ?? [];
  const guessed = Object.fromEntries(noAisle.map((p) => [p.name, guessAisle(p.name)]).filter((x): x is [string, string] => !!x[1]));
  const oldScript = state.writeVersion > 0 && state.writeVersion < SCRIPT_VERSION;
  const [filling, setFilling] = useState(false);

  if (!table) return <p className="empty">Pas encore de prix. Colle le lien de ton tableau dans Réglages.</p>;

  return (
    <>
      <header className="header">
        <h1 className="title">Articles</h1>
      </header>
      {!state.writeUrl && (
        <button className="banner-inline" onClick={goSettings}>
          Pour modifier le tableau depuis l’appli, installe d’abord le script (Réglages).
        </button>
      )}
      {state.writeUrl && noAisle.length > 0 && (
        <div className="banner-inline banner-inline--static">
          {noAisle.length} article{noAisle.length > 1 ? 's' : ''} sans rayon dans le tableau (rangé{noAisle.length > 1 ? 's' : ''} ici d’après le nom).
          {oldScript ? (
            <span className="error"> Mets à jour le script du tableau (Réglages) pour écrire les rayons.</span>
          ) : (
            Object.keys(guessed).length > 0 && (
              <button
                className="pill pill--sm pill--ink"
                disabled={filling}
                onClick={async () => {
                  setFilling(true);
                  await onSaveAisles(guessed);
                  setFilling(false);
                }}
              >
                {filling ? 'Écriture…' : `Écrire ${Object.keys(guessed).length} rayon${Object.keys(guessed).length > 1 ? 's' : ''} dans le tableau`}
              </button>
            )
          )}
        </div>
      )}
      <input className="field search" placeholder="Chercher un article…" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" />
      <div className="row filters">
        <button className={onlyMissing ? 'pill pill--sm pill--ink' : 'pill pill--sm'} onClick={() => setOnlyMissing((v) => !v)}>
          Prix manquants
        </button>
        <button className={showOrder ? 'pill pill--sm pill--ink' : 'pill pill--sm'} onClick={() => setShowOrder((v) => !v)}>
          Ordre des rayons
        </button>
      </div>
      {showOrder && <AisleOrder state={state} update={update} />}
      {q.trim() && !exact && (
        <button className="create create--item create--wide" onClick={() => (onCreateProduct(q.trim(), false), setOpenName(q.trim()), setQ(''))}>
          + article « {q.trim()} »
        </button>
      )}
      {!products.length && <p className="empty">{onlyMissing ? 'Aucun prix manquant.' : 'Aucun article.'}</p>}
      {groups.map((g) => (
      <div className="cards" key={g.aisle}>
        {g.aisle && <h2 className="aisle">{g.aisle}</h2>}
        {g.items.map((p) =>
          openName && norm(openName) === norm(p.name) ? (
            <PriceEditor
              key={p.name}
              product={p}
              stores={table.stores}
              aisles={order}
              aisle={p.aisle ? canonicalAisle(p.aisle, order) : (guessAisle(p.name) ?? OTHER)}
              onSave={onSave}
              onRename={async (n) => {
                const err = await onRename(p.name, n);
                if (!err) {
                  setOpenName(n);
                  setQ(n);
                }
                return err;
              }}
              onDelete={() => onDelete(p.name)}
              onClose={() => setOpenName(null)}
              canWrite={!!state.writeUrl}
              scriptVersion={state.writeVersion}
            />
          ) : (
            <button key={p.name} className="card article" onClick={() => setOpenName(p.name)}>
              <span className="article__name">{p.name}</span>
              <span className="card__note">{summary(p, table.stores)}</span>
            </button>
          ),
        )}
      </div>
      ))}
    </>
  );
}

function summary(p: Product, stores: string[]): string {
  const known = p.prices.map((v, i) => ({ v, s: stores[i] })).filter((x): x is { v: number; s: string } => x.v != null);
  const absent = p.absent?.filter(Boolean).length ?? 0;
  const tail = absent ? ` · absent de ${absent} magasin${absent > 1 ? 's' : ''}` : '';
  if (!known.length) return 'Aucun prix' + tail;
  const min = Math.min(...known.map((x) => x.v));
  const where = known.filter((x) => x.v === min).map((x) => x.s);
  const m = missing(p);
  return `Le moins cher : ${where.join(', ')} ${euro.format(min)}${tail}${m ? ` · ${m} prix manquant${m > 1 ? 's' : ''}` : ''}`;
}

/** Magasins sans prix ni « . ». */
const missing = (p: Product) => p.prices.filter((v, i) => v == null && !p.absent?.[i]).length;

const fmt = (v: number | null, absent?: boolean) => (absent ? '.' : v == null ? '' : String(v).replace('.', ','));

/** Texte saisi → valeur : '.' = absent du magasin, vide = pas de prix, sinon un nombre (NaN si illisible). */
function parseInput(v: string): PriceValue {
  const t = v.trim();
  if (!t) return null;
  if (t === '.') return '.';
  return Number(t.replace(',', '.').replace(/[€\s]/g, ''));
}

function PriceEditor({
  product,
  stores,
  aisles,
  aisle,
  onSave,
  onRename,
  onDelete,
  onClose,
  canWrite,
  scriptVersion,
}: {
  product: Product;
  stores: string[];
  /** Rayons proposés, et rayon actuel (du tableau ou deviné). */
  aisles: string[];
  aisle: string;
  onSave: (product: string, prices: Record<string, PriceValue>, aisle?: string) => Promise<string | null>;
  onRename: (newName: string) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
  onClose: () => void;
  canWrite: boolean;
  scriptVersion: number;
}) {
  const [name, setName] = useState(product.name);
  const renamed = name.trim() && name.trim() !== product.name;
  const [values, setValues] = useState(() => product.prices.map((v, i) => fmt(v, product.absent?.[i])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = values.map(parseInput);
  const invalid = parsed.some((v) => typeof v === 'number' && !(Number.isFinite(v) && v > 0));
  const changes: Record<string, PriceValue> = {};
  parsed.forEach((v, i) => {
    const before: PriceValue = product.absent?.[i] ? '.' : product.prices[i];
    if (v !== before) changes[stores[i]] = v;
  });
  const [aisleSel, setAisleSel] = useState(aisle);
  // Rayon à écrire : choisi, ou deviné alors que le tableau n'en a pas encore.
  const stored = product.aisle ? canonicalAisle(product.aisle, aisles) : OTHER;
  const aisleChange = aisleSel !== stored ? (aisleSel === OTHER ? '' : aisleSel) : undefined;
  const changed = Object.keys(changes).length > 0 || aisleChange !== undefined;
  const needsUpdate = (Object.values(changes).includes('.') || aisleChange !== undefined) && scriptVersion > 0 && scriptVersion < SCRIPT_VERSION;

  return (
    <div className="card editor">
      <div className="editor__head">
        <input className="field field--title" aria-label="Nom de l’article" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="icon-btn" aria-label="Fermer" onClick={onClose}>
          ×
        </button>
      </div>
      {renamed && (
        <div className="row" style={{ marginBottom: 8 }}>
          <button
            className="pill pill--sm pill--ink"
            disabled={saving || !canWrite}
            onClick={async () => {
              setSaving(true);
              setError(null);
              const err = await onRename(name.trim());
              setSaving(false);
              if (err) setError(err);
            }}
          >
            Renommer en « {name.trim()} »
          </button>
          <button className="link" onClick={() => setName(product.name)}>
            Annuler
          </button>
        </div>
      )}
      <label className="price-row aisle-row">
        <span>Rayon{!product.aisle && aisleSel !== OTHER ? ' (deviné)' : ''}</span>
        <select className="field" value={aisleSel} onChange={(e) => setAisleSel(e.target.value)}>
          {(aisles.includes(aisleSel) ? aisles : [...aisles, aisleSel]).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <p className="card__note" style={{ margin: '0 0 6px' }}>
        Prix au kilo (ou à l’unité). Vide = prix inconnu. « . » = absent de ce magasin.
      </p>
      {stores.map((s, i) => (
        <label key={s} className="price-row">
          <span>{s}</span>
          <input
            className="field price-input"
            inputMode="decimal"
            placeholder="—"
            value={values[i]}
            onChange={(e) => setValues((vs) => vs.map((v, j) => (j === i ? e.target.value : v)))}
          />
          <span className="muted">€</span>
        </label>
      ))}
      {invalid && <p className="error">Un prix n’est pas un nombre (ou « . » si l’article n’existe pas dans le magasin).</p>}
      {needsUpdate && <p className="error">Pour enregistrer « . » ou le rayon, mets d’abord à jour le script du tableau (Réglages).</p>}
      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: 8 }}>
        <button
          className="link link--danger"
          disabled={saving || !canWrite}
          onClick={async () => {
            if (!confirm(`Supprimer « ${product.name} » du tableau (toute la ligne) ?`)) return;
            setSaving(true);
            setError(null);
            const err = await onDelete();
            setSaving(false);
            if (err) setError(err);
          }}
        >
          Supprimer l’article
        </button>
        <span className="grow" />
        <button
          className="pill pill--sm pill--ink"
          disabled={!changed || invalid || needsUpdate || saving || !canWrite}
          onClick={async () => {
            setSaving(true);
            setError(null);
            const err = await onSave(product.name, changes, aisleChange);
            setSaving(false);
            if (err) setError(err);
            else onClose();
          }}
        >
          {saving ? 'Enregistrement…' : 'Enregistrer dans le tableau'}
        </button>
      </div>
    </div>
  );
}
