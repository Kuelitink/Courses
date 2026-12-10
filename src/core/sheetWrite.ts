/** Envoi des modifications au script Apps Script du tableau (voir `appsScript.ts`). */

export type SheetRequest =
  | { action: 'addProduct'; product: string; aisle?: string }
  /** Rayon par article ('' = effacer) ; crée la colonne « Rayon » au besoin. */
  | { action: 'setAisles'; aisles: Record<string, string> }
  | { action: 'renameProduct'; product: string; newName: string }
  | { action: 'deleteProduct'; product: string }
  /** Prix : nombre, `null` (effacer) ou '.' (l'article n'existe pas dans ce magasin). */
  | { action: 'setPrices'; product: string; prices: Record<string, PriceValue> };

export type PriceValue = number | null | '.';

export interface WriteConfig {
  url: string;
  secret: string;
}

export async function sheetWrite(config: WriteConfig, req: SheetRequest, fetchFn: typeof fetch = fetch): Promise<void> {
  if (!config.url.trim()) throw new Error('Écriture dans le tableau non configurée (Réglages)');
  const res = await fetchFn(config.url.trim(), {
    method: 'POST',
    // text/plain : requête « simple », acceptée par Apps Script sans pré-vérification.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...req, secret: config.secret }),
  });
  if (!res.ok) throw new Error(`Script du tableau : HTTP ${res.status}`);
  let out: { ok?: boolean; error?: string };
  try {
    out = JSON.parse(await res.text());
  } catch {
    throw new Error('Réponse illisible du script (adresse « …/exec » ? accès « Tout le monde » ?)');
  }
  if (!out.ok) {
    if (/Action inconnue/.test(out.error ?? '')) throw new Error(OUTDATED);
    throw new Error(out.error ?? 'Erreur du script');
  }
}

export const OUTDATED = 'Le script du tableau est ancien : mets-le à jour (Réglages › Modifier le tableau).';

/** Vérifie que l'adresse répond comme le script Courses ; rend sa version (1 = première), ou 0. */
export async function sheetPing(url: string, fetchFn: typeof fetch = fetch): Promise<number> {
  try {
    const res = await fetchFn(url.trim(), { cache: 'no-store' });
    const out = JSON.parse(await res.text()) as { app?: string; version?: number };
    return out.app === 'courses' ? (out.version ?? 1) : 0;
  } catch {
    return 0;
  }
}

/** Code secret aléatoire, créé une fois par appli. */
export function newSecret(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
}
