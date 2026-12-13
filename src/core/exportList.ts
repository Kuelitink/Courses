/** Liste en texte, pour la coller ailleurs : un article par ligne, précédé d'un tiret. */
export function listText(names: string[]): string {
  return names
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => `- ${n}`)
    .join('\n');
}
