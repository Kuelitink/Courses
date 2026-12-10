import { adviseItems } from '../core/plan';
import type { AppState } from '../state';
import { euro, useStore, type Update } from '../ui/common';

export function StoresScreen({ state, update, goList }: { state: AppState; update: Update; goList: () => void }) {
  const { table, ranking, index } = useStore(state);
  if (!table) return <NoPrices />;
  const priced = ranking[0]?.priced ?? 0;
  return (
    <>
      <header className="header">
        <h1 className="title">Magasins</h1>
      </header>
      {!priced ? (
        <p className="empty">Ajoute des articles du tableau à ta liste pour comparer les magasins.</p>
      ) : (
        <>
          <p className="hint">
            Coût estimé de ta liste dans chaque magasin (un kilo ou une unité par article). Un article sans prix dans un magasin y compte au prix le plus haut
            ailleurs, puisqu’il faudra l’acheter dans un autre magasin.
          </p>
          <div className="stack">
            {ranking.map((r, i) => {
              const advice = adviseItems(table, state.list.filter((x) => !x.done), r.index, state.threshold);
              const bad = advice.filter((a) => a.status === 'tooExpensive').length;
              return (
                <button
                  key={r.store}
                  className={`card rank${r.index === index ? ' rank--on' : ''}`}
                  onClick={() => {
                    update((s) => ({ ...s, store: i === 0 ? null : r.store }));
                    goList();
                  }}
                >
                  <span className="rank__pos">{i === 0 ? '★' : i + 1}</span>
                  <span className="rank__body">
                    <strong>{r.store}</strong>
                    <span className="muted">
                      {r.covered}/{r.priced} articles · {r.bestCount} au meilleur prix{bad ? ` · ${bad} trop cher${bad > 1 ? 's' : ''}` : ''}
                    </span>
                  </span>
                  <span className="rank__total">≈ {euro.format(r.estimate)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

export function NoPrices() {
  return <p className="empty">Pas encore de prix. Colle le lien de ton tableau Google Sheets dans Réglages.</p>;
}
