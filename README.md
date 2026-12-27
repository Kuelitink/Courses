# Courses

Appli Android (APK) de liste de courses, construite comme [Planning](https://github.com/Kuelitink/Planning)
(React + Vite + TypeScript, empaquetée par Capacitor).

- **Prix** : lus dans un tableau Google Sheets (une ligne par produit, une colonne par magasin, prix au
  kilo ou à l'unité). Coller le lien du tableau dans Réglages ; il doit être partagé « Tous les
  utilisateurs disposant du lien ». Les prix sont rechargés à chaque ouverture, la dernière copie sert
  hors ligne.
- **Liste**, comme une liste Google Keep : « + Élément de liste », Entrée passe à la ligne suivante,
  on modifie un article en tapant dessus, on le déplace par appui long, les articles cochés vont
  « Dans le panier » (replié). Suggestions dès la première lettre ; un plat s'ajoute en une ligne
  suivie de ses ingrédients en sous-lignes. Un nom inconnu propose « + article » (nouvelle ligne
  dans le tableau) ou « + plat » (nouveau plat). Pas de quantités.
- **Articles** : chercher un article et modifier ses prix par magasin, écrits dans le tableau.
  « . » dans une case = l'article n'existe pas dans ce magasin.
- **Rayons** : ceux du tableau (1re colonne, nom du rayon sur la 1re ligne de son groupe, articles
  en 2e colonne), dans l'ordre du tableau. Liste « Par rayon » = ordre des lignes du tableau, sans
  titres. Articles : rangés par rayon, filtre « Prix manquants ». Un article créé depuis l'appli
  va en fin de tableau, rayon « À classer ».
- **Copier la liste** : texte dans le presse-papiers, un article par ligne précédé d'un tiret.
- **Plats** : plat → ingrédients, saisis comme la liste (suggestions, « + article »).
- **Écriture dans le tableau** : un script Google Apps Script (`src/core/appsScript.ts`), copié depuis
  Réglages et déployé en « Application Web ». L'appli lui envoie les prix et les nouveaux articles,
  avec un code secret propre à l'appli.
- **Magasin conseillé** : celui où la liste revient le moins cher (règle en tête de `src/core/plan.ts`).
  Dans ce magasin, chaque article est marqué :
  - **vert** : prix le plus bas de tous les magasins → prendre du stock ;
  - **rouge** : plus de 30 % (réglable) au-dessus du moins cher → ne pas l'acheter ici ;
  - **gris** : pas de prix (ou « . » : absent) dans ce magasin, avec le magasin le moins cher.
- Les données (liste, plats, réglages) restent sur le téléphone (localStorage).

## Commandes

```bash
npm install
npm run dev          # http://localhost:5173 (dans le navigateur, Google bloque la lecture du tableau : CORS)
npm test
npm run typecheck
npm run build:android                      # appli web copiée dans android/
cd android && ./gradlew assembleDebug      # APK de test (JDK 21 et SDK Android requis)
node scripts/gen-icons.mjs                 # régénère les icônes
```

## APK

Chaque push sur `main` lance `.github/workflows/android.yml` : tests, APK signée, publiée dans une
release `apk-<numéro>`. Une seule fois : ajouter le secret `ANDROID_KEYSTORE_PASSWORD` (Settings ›
Secrets and variables › Actions). Réglages › « Rechercher une mise à jour » propose la nouvelle APK.
