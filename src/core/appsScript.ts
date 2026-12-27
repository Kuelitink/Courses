/**
 * Script Google Apps Script à coller dans le tableau (Extensions › Apps Script), puis à déployer en
 * « Application Web ». L'appli lui envoie les modifications (prix, nouveaux articles) ; un code
 * secret, propre à chaque appli, empêche quiconque d'autre d'écrire.
 */
/** Version du script : à augmenter quand il gagne une action (l'appli propose alors de le mettre à jour). */
export const SCRIPT_VERSION = 5;

export function appsScriptSource(secret: string): string {
  return `// Courses : permet à l'appli d'écrire dans ce tableau (prix, nouveaux articles).
// Déployer › Nouveau déploiement › Application Web ; Exécuter en tant que : moi ;
// Qui a accès : tout le monde. Coller l'adresse obtenue (…/exec) dans l'appli.
const SECRET = ${JSON.stringify(secret)};

const VERSION = 5;

function doGet() {
  return json_({ ok: true, app: 'courses', version: VERSION });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const req = JSON.parse(e.postData.contents);
    if (req.secret !== SECRET) throw new Error('Code secret incorrect');
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    return json_(handle_(sheet, req));
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function norm_(s) {
  return String(s).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/\\s+/g, ' ').trim();
}

function store_(s) {
  return norm_(String(s).replace(/^\\s*prix\\s+au\\s+(kg|kilo)\\s+/i, ''));
}

function handle_(sheet, req) {
  const values = sheet.getDataRange().getDisplayValues();
  // Ligne des magasins : parmi les 5 premières, celle qui a le plus de cases de texte.
  let headerAt = 0;
  let best = -1;
  for (let i = 0; i < Math.min(5, values.length); i++) {
    const score = values[i].slice(1).filter(function (c) {
      const t = String(c).trim();
      return t && !/^[\\d\\s.,€]+$/.test(t);
    }).length;
    if (score > best) { best = score; headerAt = i; }
  }
  const header = values[headerAt];
  // Colonne des articles (« Produit… » ou « Article… », sinon la première) ; rayons : colonne
  // « Rayon », sinon la première quand les articles sont plus à droite.
  let pc = 0;
  for (let c = 0; c < header.length; c++) if (/produit|article/.test(norm_(header[c]))) { pc = c; break; }
  let ac = -1;
  for (let c = 0; c < header.length; c++) if (/^rayons?$/.test(norm_(header[c]))) ac = c;
  if (ac < 0 && pc > 0) ac = 0;
  function productRow(name) {
    for (let r = headerAt + 1; r < values.length; r++) if (norm_(values[r][pc]) === norm_(name)) return r;
    return -1;
  }
  function storeCol(name) {
    for (let c = pc + 1; c < header.length; c++) if (c !== ac && String(header[c]).trim() && store_(header[c]) === store_(name)) return c;
    return -1;
  }
  // Rayon d'une ligne : le dernier écrit au-dessus (ou sur) elle.
  function aisleAt(row) {
    if (ac < 0) return '';
    for (let r = row; r > headerAt; r--) if (String(values[r][ac]).trim()) return String(values[r][ac]).trim();
    return '';
  }

  if (req.action === 'addProduct') {
    const name = String(req.product || '').trim();
    if (!name) throw new Error('Nom d’article vide');
    if (productRow(name) >= 0) return { ok: true, existed: true };
    let last = headerAt;
    for (let r = headerAt + 1; r < values.length; r++) if (String(values[r][pc]).trim()) last = r;
    sheet.insertRowAfter(last + 1);
    sheet.getRange(last + 2, pc + 1).setValue(name);
    // Nouvel article : à la fin, dans le rayon « À classer » (à déplacer à la main dans le tableau).
    if (ac >= 0 && norm_(aisleAt(last)) !== norm_('À classer')) sheet.getRange(last + 2, ac + 1).setValue('À classer');
    return { ok: true };
  }

  if (req.action === 'renameProduct') {
    const r = productRow(req.product);
    if (r < 0) throw new Error('Article introuvable : ' + req.product);
    const name = String(req.newName || '').trim();
    if (!name) throw new Error('Nouveau nom vide');
    const other = productRow(name);
    if (other >= 0 && other !== r) throw new Error('« ' + name + ' » existe déjà');
    sheet.getRange(r + 1, pc + 1).setValue(name);
    return { ok: true };
  }

  if (req.action === 'deleteProduct') {
    const r = productRow(req.product);
    if (r < 0) return { ok: true, missing: true };
    // Première ligne d'un rayon : le nom du rayon passe à la ligne suivante.
    const label = ac >= 0 ? String(values[r][ac]).trim() : '';
    const next = values[r + 1];
    if (label && next && String(next[pc]).trim() && !String(next[ac]).trim()) sheet.getRange(r + 2, ac + 1).setValue(label);
    sheet.deleteRow(r + 1);
    return { ok: true };
  }

  if (req.action === 'setPrices') {
    const r = productRow(req.product);
    if (r < 0) throw new Error('Article introuvable : ' + req.product);
    const prices = req.prices || {};
    for (const s in prices) {
      const c = storeCol(s);
      if (c < 0) throw new Error('Magasin introuvable : ' + s);
      const v = prices[s];
      // '.' : l'article n'existe pas dans ce magasin.
      sheet.getRange(r + 1, c + 1).setValue(v === null || v === '' ? '' : v === '.' ? '.' : Number(v));
    }
    return { ok: true };
  }

  throw new Error('Action inconnue : ' + req.action);
}
`;
}
