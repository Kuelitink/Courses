/** Envoi des modifications au script Apps Script du tableau (voir `appsScript.ts`). */

export type SheetRequest =
  | { action: 'addProduct'; product: string }
  | { action: 'setPrices'; product: string; prices: Record<string, number | null> };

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
  if (!out.ok) throw new Error(out.error ?? 'Erreur du script');
}

/** Vérifie que l'adresse répond comme le script Courses. */
export async function sheetPing(url: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchFn(url.trim(), { cache: 'no-store' });
    const out = JSON.parse(await res.text()) as { app?: string };
    return out.app === 'courses';
  } catch {
    return false;
  }
}

/** Code secret aléatoire, créé une fois par appli. */
export function newSecret(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
}
