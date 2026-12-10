import { DEFAULT_AISLES, fullOrder, moveAisle, OTHER } from '../core/aisles';
import { useEffect, useState } from 'react';
import { appsScriptSource, SCRIPT_VERSION } from '../core/appsScript';
import { newSecret, sheetPing } from '../core/sheetWrite';
import { BUILD_NUMBER, isNative } from '../native/platform';
import { latestApk, RELEASES_PAGE, type ApkRelease } from '../native/update';
import type { AppState } from '../state';
import { num, pct, type Update } from '../ui/common';

export function SettingsScreen({
  state,
  update,
  reload,
  loading,
  error,
}: {
  state: AppState;
  update: Update;
  reload: (url?: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}) {
  const [url, setUrl] = useState(state.sheetUrl);
  const [apk, setApk] = useState<ApkRelease | null>(null);
  const [checking, setChecking] = useState(false);
  const [upToDate, setUpToDate] = useState<string | null>(null);
  const checkUpdate = async () => {
    setChecking(true);
    setUpToDate(null);
    const r = await latestApk();
    setChecking(false);
    if (!r) setUpToDate('Impossible de vérifier (pas de réseau ?)');
    else if (r.build > BUILD_NUMBER) setApk(r);
    else setUpToDate(`Tu as la dernière version (n°${BUILD_NUMBER}).`);
  };
  // Vérification discrète à l'ouverture des réglages.
  useEffect(() => {
    if (!isNative || !BUILD_NUMBER) return;
    let cancelled = false;
    void latestApk().then((r) => !cancelled && r && r.build > BUILD_NUMBER && setApk(r));
    return () => {
      cancelled = true;
    };
  }, []);

  const t = state.prices;
  return (
    <>
      <header className="header">
        <h1 className="title">Réglages</h1>
      </header>

      <section className="card stack">
        <label className="label" htmlFor="sheet">
          Lien du tableau Google Sheets
        </label>
        <input id="sheet" className="field" placeholder="https://docs.google.com/spreadsheets/d/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <p className="hint">Partage du tableau : « Tous les utilisateurs disposant du lien » en lecture. Une ligne par produit, une colonne par magasin.</p>
        <div className="row">
          <button
            className="pill pill--sm pill--ink"
            disabled={loading || !url.trim()}
            onClick={() => {
              update((s) => ({ ...s, sheetUrl: url.trim() }));
              void reload(url.trim());
            }}
          >
            {loading ? 'Chargement…' : 'Charger les prix'}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {t && (
          <p className="hint">
            {t.products.length} produits, {t.stores.length} magasins ({t.stores.join(', ')}).
            {state.pricesAt && ` Mis à jour le ${new Date(state.pricesAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.`}
          </p>
        )}
      </section>

      <WriteSettings state={state} update={update} />

      <section className="card stack section">
        <label className="label" htmlFor="seuil">
          « Beaucoup trop cher » à partir de {pct(state.threshold)} par rapport au moins cher
        </label>
        <input
          id="seuil"
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(state.threshold * 100)}
          onChange={(e) => update((s) => ({ ...s, threshold: Number(e.target.value) / 100 }))}
        />
      </section>

      <AisleOrder state={state} update={update} />

      <section className="card stack section">
        <span className="label">Mise à jour</span>
        <p className="hint" style={{ margin: 0 }}>
          Courses v0.6{BUILD_NUMBER ? ` · version n°${BUILD_NUMBER}` : ''}
        </p>
        {apk ? (
          <a className="pill pill--sm pill--pop update-btn" href={apk.url} target="_blank" rel="noopener">
            Télécharger la version n°{apk.build}
          </a>
        ) : (
          <div className="row">
            <button className="pill pill--sm pill--ink" disabled={checking} onClick={() => void checkUpdate()}>
              {checking ? 'Vérification…' : 'Rechercher une mise à jour'}
            </button>
          </div>
        )}
        {upToDate && <p className="hint" style={{ margin: 0 }}>{upToDate}</p>}
        <a className="hint" href={RELEASES_PAGE} target="_blank" rel="noopener">
          Toutes les versions
        </a>
      </section>

      <section className="section hint">
        <p>
          {num.format(state.list.length)} article{state.list.length > 1 ? 's' : ''} dans la liste, {num.format(state.recipes.length)} plat{state.recipes.length > 1 ? 's' : ''}.
        </p>
      </section>
    </>
  );
}

/** Ordre des rayons, celui du parcours dans le magasin. */
function AisleOrder({ state, update }: { state: AppState; update: Update }) {
  const [open, setOpen] = useState(false);
  const order = fullOrder(state.aisles, state.prices).filter((a) => a !== OTHER);
  const isDefault = order.join('|') === DEFAULT_AISLES.join('|');
  return (
    <section className="card stack section">
      <button className="label label--toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        Ordre des rayons {open ? '▴' : '▾'}
      </button>
      {!open && <p className="hint" style={{ margin: 0 }}>{order.join(' › ')}</p>}
      {open && (
        <>
          <ol className="aisle-order">
            {order.map((a, i) => (
              <li key={a}>
                <span className="grow">{a}</span>
                <button className="icon-btn" aria-label="Monter" disabled={i === 0} onClick={() => update((s) => ({ ...s, aisles: moveAisle(order, a, -1) }))}>
                  ↑
                </button>
                <button className="icon-btn" aria-label="Descendre" disabled={i === order.length - 1} onClick={() => update((s) => ({ ...s, aisles: moveAisle(order, a, 1) }))}>
                  ↓
                </button>
              </li>
            ))}
          </ol>
          {!isDefault && (
            <button className="link" onClick={() => update((s) => ({ ...s, aisles: DEFAULT_AISLES }))}>
              Remettre l’ordre habituel
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** Écriture dans le tableau : script Apps Script à installer une fois. */
function WriteSettings({ state, update }: { state: AppState; update: Update }) {
  const [url, setUrl] = useState(state.writeUrl);
  const [status, setStatus] = useState<string | null>(null);
  const [showScript, setShowScript] = useState(false);
  // Version du script installé (0 = inconnu ou injoignable).
  const [version, setVersion] = useState<number | null>(null);
  useEffect(() => {
    if (state.writeUrl)
      void sheetPing(state.writeUrl).then((v) => {
        setVersion(v);
        if (v) update((s) => ({ ...s, writeVersion: v }));
      });
  }, [state.writeUrl, update]);
  const outdated = !!state.writeUrl && version != null && version > 0 && version < SCRIPT_VERSION;
  // Code secret créé une fois, glissé dans le script à copier.
  useEffect(() => {
    if (!state.writeSecret) update((s) => (s.writeSecret ? s : { ...s, writeSecret: newSecret() }));
  }, [state.writeSecret, update]);
  const script = appsScriptSource(state.writeSecret);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setStatus('Script copié.');
    } catch {
      setShowScript(true);
      setStatus('Copie impossible : sélectionne le texte ci-dessous et copie-le.');
    }
  };

  return (
    <section className="card stack section">
      <span className="label">Modifier le tableau depuis l’appli</span>
      {outdated ? (
        <>
          <p className="error">Le script du tableau est ancien : mets-le à jour (rayons, « . » pour un article absent d’un magasin).</p>
          <ol className="steps">
            <li>
              <button className="pill pill--sm pill--ink" onClick={() => void copy()}>
                Copier le nouveau script
              </button>
            </li>
            <li>Sur un ordinateur : tableau › Extensions › Apps Script. Efface tout, colle, enregistre.</li>
            <li>Déployer › Gérer les déploiements › crayon › Version : « Nouvelle version » › Déployer. L’adresse ne change pas.</li>
            <li>Reviens ici et appuie sur « Vérifier et enregistrer ».</li>
          </ol>
        </>
      ) : state.writeUrl ? (
        <p className="hint" style={{ margin: 0 }}>
          {version === 0
            ? 'Le script ne répond pas pour l’instant (pas de réseau ?).'
            : 'Branché : les prix, les nouveaux articles, les renommages, suppressions et rayons sont écrits dans le tableau.'}
        </p>
      ) : (
        <ol className="steps">
          <li>
            <button className="pill pill--sm pill--ink" onClick={() => void copy()}>
              Copier le script
            </button>
          </li>
          <li>Sur un ordinateur, ouvre le tableau › Extensions › Apps Script. Efface tout, colle le script, enregistre (icône disquette).</li>
          <li>Déployer › Nouveau déploiement › roue dentée › Application Web. « Exécuter en tant que » : moi. « Qui a accès » : tout le monde. Déployer.</li>
          <li>Autorise l’accès (si Google avertit : Paramètres avancés › Accéder au projet).</li>
          <li>Copie l’« URL de l’application Web » (elle finit par /exec), envoie-la sur le téléphone et colle-la ci-dessous.</li>
        </ol>
      )}
      <input className="field" placeholder="https://script.google.com/macros/s/…/exec" value={url} onChange={(e) => setUrl(e.target.value)} />
      <div className="row">
        <button
          className="pill pill--sm pill--ink"
          disabled={!url.trim()}
          onClick={async () => {
            setStatus('Vérification…');
            const v = await sheetPing(url);
            if (v) {
              update((s) => ({ ...s, writeUrl: url.trim(), writeVersion: v }));
              setVersion(v);
              setStatus(v < SCRIPT_VERSION ? 'Script trouvé, mais ancien : suis les étapes ci-dessus.' : 'Script trouvé : c’est branché.');
            } else setStatus('Le script ne répond pas. Vérifie l’adresse (…/exec) et « Qui a accès : tout le monde ».');
          }}
        >
          Vérifier et enregistrer
        </button>
        {state.writeUrl && (
          <button className="link" onClick={() => void copy()}>
            Recopier le script
          </button>
        )}
      </div>
      {status && (
        <p className="hint" style={{ margin: 0 }}>
          {status}
        </p>
      )}
      {showScript && <textarea className="field script" readOnly value={script} onFocus={(e) => e.target.select()} />}
    </section>
  );
}
