/**
 * Lecture du tableau Google Sheets des prix.
 *
 * Format attendu (première feuille) : une ligne d'en-tête donne les magasins, la première colonne
 * les produits, chaque case le prix au kilo (ou à l'unité) du produit dans ce magasin.
 * La ligne d'en-tête peut être précédée de lignes de titre (ex. « prix au kg » seul en B1) : c'est,
 * parmi les premières lignes, celle qui a le plus de cases de texte (hors prix) après la 1re colonne.
 * Les cases vides = prix inconnu ; « . » = l'article n'existe pas dans ce magasin. Les lignes sans nom de produit sont ignorées (ex. ligne de totaux).
 * Une colonne titrée « Rayon » donne le rayon de chaque article (ce n'est pas un magasin).
 */

export interface PriceTable {
  stores: string[];
  products: Product[];
}

export interface Product {
  name: string;
  /** Un prix par magasin (même ordre que `stores`), `null` si inconnu ou absent. */
  prices: (number | null)[];
  /** Magasins où l'article n'existe pas (« . » dans la case). Absent = aucun. */
  absent?: boolean[];
  /** Rayon écrit dans la colonne « Rayon » du tableau. */
  aisle?: string;
}

const isAisleHeader = (h: string) => /^rayons?$/.test(norm(h));

/** « . » dans une case : l'article n'existe pas dans ce magasin. */
export const ABSENT_MARK = '.';
export const isAbsentMark = (raw: string): boolean => raw.trim() === ABSENT_MARK;

/** Découpe un CSV (guillemets, virgules et retours à la ligne dans les champs). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** « 11,30€ », « 1.1 », « 0,4083 » → nombre ; vide ou illisible → `null`. */
export function parsePrice(raw: string): number | null {
  const s = raw.replace(/[€\s ]/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Nom de magasin lisible : « prix au kg Leclerc Valence » → « Leclerc Valence ». */
function cleanStore(raw: string): string {
  const s = raw.trim().replace(/^prix\s+au\s+(kg|kilo)\s+/i, '').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parsePriceTable(csv: string): PriceTable {
  const rows = parseCsv(csv);
  let headerAt = 0;
  let bestScore = -1;
  rows.slice(0, 5).forEach((r, i) => {
    const score = r.slice(1).filter((c) => c.trim() && parsePrice(c) == null).length;
    if (score > bestScore) {
      bestScore = score;
      headerAt = i;
    }
  });
  const header = rows[headerAt] ?? [];
  // Colonnes de magasins : en-tête non vide.
  const cols: number[] = [];
  const stores: string[] = [];
  const aisleCol = header.findIndex((h, i) => i > 0 && isAisleHeader(h));
  header.forEach((h, i) => {
    if (i > 0 && h.trim() && i !== aisleCol) {
      cols.push(i);
      stores.push(cleanStore(h));
    }
  });
  const products: Product[] = [];
  for (const r of rows.slice(headerAt + 1)) {
    const name = (r[0] ?? '').trim();
    if (!name) continue;
    const absent = cols.map((i) => isAbsentMark(r[i] ?? ''));
    const aisle = aisleCol > 0 ? (r[aisleCol] ?? '').trim() : '';
    products.push({
      name,
      prices: cols.map((i) => parsePrice(r[i] ?? '')),
      ...(absent.some(Boolean) ? { absent } : {}),
      ...(aisle ? { aisle } : {}),
    });
  }
  return { stores, products };
}

/**
 * Lien collé par l'utilisateur → lien CSV.
 * `…/spreadsheets/d/<id>/edit#gid=<gid>` → export CSV de cette feuille ; un lien « publié sur le
 * web » (`/d/e/…`) ou déjà CSV est gardé tel quel (avec `output=csv`).
 */
export function csvUrls(input: string): string[] {
  const url = input.trim();
  if (!url) return [];
  if (/\/spreadsheets\/d\/e\//.test(url)) {
    return [/output=csv/.test(url) ? url : url.replace(/\/pub(html)?(\?.*)?$/, '/pub?output=csv')];
  }
  const id = /\/spreadsheets\/d\/([\w-]+)/.exec(url)?.[1];
  if (!id) return [url];
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1];
  const base = `https://docs.google.com/spreadsheets/d/${id}`;
  return [
    `${base}/export?format=csv${gid ? `&gid=${gid}` : ''}`,
    // Repli : même données, servies sans redirection.
    `${base}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ''}`,
  ];
}

/** Télécharge et lit le tableau (essaie chaque lien jusqu'au premier qui marche). */
export async function fetchPriceTable(input: string, fetchFn: typeof fetch = fetch): Promise<PriceTable> {
  let lastError: unknown = new Error('Lien du tableau vide');
  for (const url of csvUrls(input)) {
    try {
      const res = await fetchFn(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (/^\s*<!doctype html|^\s*<html/i.test(text)) throw new Error('Le tableau n’est pas partagé (« Tous les utilisateurs disposant du lien »)');
      const table = parsePriceTable(text);
      if (!table.stores.length || !table.products.length) throw new Error('Tableau vide ou mal formé');
      return table;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

/** Clé de comparaison : minuscules, sans accents ni espaces superflus. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function findProduct(table: PriceTable | null, name: string): Product | undefined {
  if (!table) return undefined;
  const key = norm(name);
  return table.products.find((p) => norm(p.name) === key);
}
