/**
 * Rayons de supermarché : colonne « Rayon » du tableau, sinon rayon deviné d'après le nom.
 * L'ordre par défaut suit le parcours d'un supermarché (frais d'abord, surgelés à la fin).
 */

import { findProduct, norm, type PriceTable } from './sheet';

export const OTHER = 'Autre';

export const DEFAULT_AISLES = [
  'Fruits et légumes',
  'Boulangerie',
  'Traiteur, viande, végé',
  'Poissonnerie',
  'Crèmerie, œufs',
  'Fromages',
  'Épicerie salée',
  'Épicerie sucrée',
  'Boissons',
  'Hygiène, beauté',
  'Entretien, maison',
  'Surgelés',
];

const [FL, BOUL, FRAIS, POISSON, CREM, FROM, SALE, SUCRE, BOISS, HYG, ENT, SURG] = DEFAULT_AISLES;

/**
 * Mots-clés → rayon, du plus précis au plus général : le premier qui commence un mot du nom
 * l'emporte (« vinaigre blanc » avant « vinaigre », « vinaigre » avant « vin »).
 */
const RULES: [string, string][] = [
  // Expressions précises
  ['vinaigre blanc', ENT],
  ['beurre de cacahuete', SUCRE],
  ['puree de tomate', SALE],
  ['tomates concassees', SALE],
  ['tomate concassee', SALE],
  ['coulis', SALE],
  ['ail semoule', SALE],
  ['bouillon', SALE],
  ['pomme de terre', FL],
  ['pate brisee', FRAIS],
  ['pate feuilletee', FRAIS],
  ['pate a pizza', FRAIS],
  ['fromage blanc', CREM],
  ['petit suisse', CREM],
  ['lait d', BOISS],
  ['lait vegetal', BOISS],
  ['papier toilette', HYG],
  ['gel douche', HYG],
  ['liquide vaisselle', ENT],
  ['essuie tout', ENT],
  ['papier alu', ENT],
  ['sac poubelle', ENT],
  ['choucroute', FRAIS],
  ['laitue', FL],
  ['surgele', SURG],
  // Fruits et légumes
  ...['oignon', 'ail', 'echalote', 'gingembre', 'patate', 'poivron', 'courgette', 'bringel', 'aubergine', 'navet', 'champignon', 'banane', 'pomme', 'poire', 'orange', 'citron', 'tomate', 'carotte', 'salade', 'poireau', 'chou', 'brocoli', 'epinard', 'avocat', 'concombre', 'fraise', 'raisin', 'kiwi', 'mangue', 'clementine', 'persil', 'coriandre', 'basilic', 'menthe', 'legume', 'fruit', 'potiron', 'courge', 'betterave', 'radis', 'haricots verts', 'patate douce'].map((k): [string, string] => [k, FL]),
  // Boulangerie
  ...['pain', 'baguette', 'brioche', 'croissant', 'viennoiserie'].map((k): [string, string] => [k, BOUL]),
  // Traiteur, viande, végé
  ...['seitan', 'tofu', 'tempeh', 'steak', 'knacki', 'saucisse', 'merguez', 'jambon', 'bacon', 'lardon', 'raviole', 'houmous', 'falafel', 'poulet', 'viande', 'boeuf', 'porc', 'dinde', 'gnocchi', 'nugget', 'cordon bleu', 'chorizo', 'saucisson'].map((k): [string, string] => [k, FRAIS]),
  // Poissonnerie
  ...['saumon', 'cabillaud', 'crevette', 'poisson', 'moule'].map((k): [string, string] => [k, POISSON]),
  // Crèmerie
  ...['oeuf', 'creme', 'margarine', 'beurre', 'yaourt', 'yogourt', 'skyr', 'lait'].map((k): [string, string] => [k, CREM]),
  // Fromages
  ...['fromage', 'raclette', 'coulommiers', 'emmental', 'comte', 'mozzarella', 'parmesan', 'feta', 'chevre', 'camembert', 'brie', 'gruyere', 'cheddar', 'reblochon', 'roquefort'].map((k): [string, string] => [k, FROM]),
  // Épicerie salée
  ...['pate', 'spaghetti', 'tortillani', 'macaroni', 'tagliatelle', 'penne', 'riz', 'semoule', 'puree', 'pesto', 'thon', 'sardine', 'huile', 'vinaigre', 'thym', 'poivre', 'sel', 'harissa', 'epice', 'curry', 'cumin', 'paprika', 'moutarde', 'mayonnaise', 'ketchup', 'sauce', 'conserve', 'lentille', 'pois chiche', 'haricot', 'quinoa', 'boulgour', 'pst', 'proteine', 'olive', 'chips', 'cracker', 'soupe', 'nouille', 'tortilla', 'wrap'].map((k): [string, string] => [k, SALE]),
  // Épicerie sucrée
  ...['miel', 'avoine', 'cereale', 'muesli', 'granola', 'noix', 'noisette', 'amande', 'cajou', 'graine', 'chocolat', 'sucre', 'farine', 'levure', 'confiture', 'biscuit', 'gateau', 'compote', 'cafe', 'the', 'cacao', 'pate a tartiner'].map((k): [string, string] => [k, SUCRE]),
  // Boissons
  ...['eau', 'jus', 'soda', 'biere', 'vin', 'sirop', 'boisson', 'limonade'].map((k): [string, string] => [k, BOISS]),
  // Hygiène, beauté
  ...['savon', 'shampoing', 'shampooing', 'dentifrice', 'deodorant', 'pq', 'coton', 'rasoir', 'mouchoir', 'brosse a dent', 'creme solaire', 'serviette hygienique', 'tampon'].map((k): [string, string] => [k, HYG]),
  // Entretien, maison
  ...['lessive', 'eponge', 'poubelle', 'aluminium', 'film', 'sac', 'javel', 'nettoyant', 'adoucissant', 'pastille lave', 'ampoule', 'pile'].map((k): [string, string] => [k, ENT]),
  // Surgelés
  ...['glace', 'frite', 'surgel'].map((k): [string, string] => [k, SURG]),
];

/** Nom en mots simples : « Huile d'olive » → « huile d olive ». */
const words = (s: string) => ' ' + norm(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Rayon deviné d'après le nom, ou `null`. */
export function guessAisle(name: string): string | null {
  const w = words(name);
  for (const [k, aisle] of RULES) if (w.includes(' ' + k)) return aisle;
  return null;
}

/** Nom de rayon du tableau → nom connu (« crèmerie » → « Crèmerie, œufs »), sinon tel quel. */
export function canonicalAisle(raw: string, order: string[]): string {
  const key = norm(raw);
  if (!key) return OTHER;
  return order.find((a) => norm(a) === key || norm(a.split(',')[0]) === key) ?? raw.trim();
}

/** Ordre complet : celui des réglages, puis les rayons inconnus du tableau, « Autre » en dernier. */
export function fullOrder(order: string[], table: PriceTable | null): string[] {
  const out = order.filter((a) => a !== OTHER);
  for (const p of table?.products ?? []) {
    if (!p.aisle) continue;
    const a = canonicalAisle(p.aisle, out);
    if (a !== OTHER && !out.includes(a)) out.push(a);
  }
  return [...out, OTHER];
}

/** Rayon d'un article : celui du tableau, sinon deviné, sinon « Autre ». */
export function aisleOf(name: string, table: PriceTable | null, order: string[]): string {
  const p = findProduct(table, name);
  if (p?.aisle) return canonicalAisle(p.aisle, order);
  return guessAisle(name) ?? OTHER;
}

/** Regroupe par rayon, dans l'ordre donné ; les rayons vides sont omis. */
export function groupByAisle<T>(items: T[], aisle: (x: T) => string, order: string[]): { aisle: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const x of items) {
    const a = aisle(x);
    map.set(a, [...(map.get(a) ?? []), x]);
  }
  const keys = [...order.filter((a) => map.has(a)), ...[...map.keys()].filter((a) => !order.includes(a))];
  return keys.map((a) => ({ aisle: a, items: map.get(a)! }));
}

/** Monte (-1) ou descend (+1) un rayon dans l'ordre. */
export function moveAisle(order: string[], aisle: string, dir: -1 | 1): string[] {
  const i = order.indexOf(aisle);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const out = [...order];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
