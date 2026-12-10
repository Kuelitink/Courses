import { useMemo, useState } from 'react';
import { norm, type Product } from '../core/sheet';
import { suggest } from '../core/suggest';
import type { AppState } from '../state';
import { euro } from '../ui/common';

/** Onglet Articles : chercher un article et modifier ses prix, écrits dans le tableau. */
export function ArticlesScreen({
  state,
  onSave,
  onCreateProduct,
  onRename,
  onDelete,
  goSettings,
}: {
  state: AppState;
  /** Enregistre les prix modifiés (`null` = effacer) ; rend une erreur éventuelle. */
  onSave: (product: string, prices: Record<string, number | null>) => Promise<string | null>;
  onCreateProduct: (name: string, addToList: boolean) => void;
  onRename: (product: string, newName: string) => Promise<string | null>;
  onDelete: (product: string) => Promise<string | null>;
  goSettings: () => void;
}) {
  const table = state.prices;
  const [q, setQ] = useState('');
  const [openName, setOpenName] = useState<string | null>(null);
  const products = useMemo(() => {
    if (!table) return [];
    if (!q.trim()) return [...table.products].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const names = suggest(q, table, [], 200).items.map((x) => x.name);
    return names.map((n) => table.products.find((p) => p.name === n)!).filter(Boolean);
  }, [table, q]);
  const exact = !!table?.products.some((p) => norm(p.name) === norm(q));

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
      <input className="field search" placeholder="Chercher un article…" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" />
      {q.trim() && !exact && (
        <button className="create create--item create--wide" onClick={() => (onCreateProduct(q.trim(), false), setOpenName(q.trim()), setQ(''))}>
          + article « {q.trim()} »
        </button>
      )}
      <div className="cards">
        {products.map((p) =>
          openName && norm(openName) === norm(p.name) ? (
            <PriceEditor
              key={p.name}
              product={p}
              stores={table.stores}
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
            />
          ) : (
            <button key={p.name} className="card article" onClick={() => setOpenName(p.name)}>
              <span className="article__name">{p.name}</span>
              <span className="card__note">{summary(p, table.stores)}</span>
            </button>
          ),
        )}
      </div>
    </>
  );
}

function summary(p: Product, stores: string[]): string {
  const known = p.prices.map((v, i) => ({ v, s: stores[i] })).filter((x): x is { v: number; s: string } => x.v != null);
  if (!known.length) return 'Aucun prix';
  const min = Math.min(...known.map((x) => x.v));
  const where = known.filter((x) => x.v === min).map((x) => x.s);
  return `Le moins cher : ${where.join(', ')} ${euro.format(min)} · ${known.length} magasin${known.length > 1 ? 's' : ''}`;
}

const fmt = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

function PriceEditor({
  product,
  stores,
  onSave,
  onRename,
  onDelete,
  onClose,
  canWrite,
}: {
  product: Product;
  stores: string[];
  onSave: (product: string, prices: Record<string, number | null>) => Promise<string | null>;
  onRename: (newName: string) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
  onClose: () => void;
  canWrite: boolean;
}) {
  const [name, setName] = useState(product.name);
  const renamed = name.trim() && name.trim() !== product.name;
  const [values, setValues] = useState(() => product.prices.map(fmt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = values.map((v) => (v.trim() ? Number(v.replace(',', '.').replace(/[€\s]/g, '')) : null));
  const invalid = parsed.some((v) => v != null && !(Number.isFinite(v) && v > 0));
  const changes: Record<string, number | null> = {};
  parsed.forEach((v, i) => {
    if (v !== product.prices[i] && !(v == null && product.prices[i] == null)) changes[stores[i]] = v;
  });
  const changed = Object.keys(changes).length > 0;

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
      <p className="card__note" style={{ margin: '0 0 6px' }}>
        Prix au kilo (ou à l’unité). Laisser vide = pas de prix.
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
      {invalid && <p className="error">Un prix n’est pas un nombre.</p>}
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
          disabled={!changed || invalid || saving || !canWrite}
          onClick={async () => {
            setSaving(true);
            setError(null);
            const err = await onSave(product.name, changes);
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
