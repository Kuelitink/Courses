# Courses — notes pour Claude

- **Pousser directement sur `main`**, sans branche ni pull request. Chaque push lance les tests et
  l'APK publiée en release (`.github/workflows/android.yml`).
- Avant de pousser : `npm test`, `npm run typecheck` et `npm run build` doivent passer.
- Interface, commentaires et messages de commit en français ; DA « Carnet » : fond crème, Figtree, lignes en cartes (`src/theme.css`, maquettes validées sur la toile de propositions).
- Dépôt public : ne pas y mettre le lien du tableau de prix ni de données personnelles ; tests avec
  données fictives.
- `android/courses-release.p12` (clé de signature) est créé par le workflow et protégé par le secret
  `ANDROID_KEYSTORE_PASSWORD` : ne jamais le supprimer ni le remplacer.
- Lecture du tableau dans l'APK : `CapacitorHttp` (capacitor.config.ts) évite le blocage CORS de Google.
- Écrans dans `src/screens/` ; logique pure dans `src/core/` (testée) ; script du tableau : `src/core/appsScript.ts` (testé avec un faux tableur, `tests/appsScript.test.ts`).
