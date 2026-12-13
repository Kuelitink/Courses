import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { addItem, addRecipe, findRecipe, insertAfter, moveItem, removeItem, todoBlocks, toggleItem, type Recipe } from '../core/list';
import { listText } from '../core/exportList';
import { copyText } from '../ui/clipboard';
import { aisleOf, fullOrder, groupByAisle } from '../core/aisles';
import { adviseItems, type ItemAdvice, type ListItem } from '../core/plan';
import { suggest } from '../core/suggest';
import type { AppState } from '../state';
import { euro, useStore, type Update } from '../ui/common';

/* Liste façon Google Keep : une carte par article, un plat suivi de ses ingrédients en sous-lignes. */

export function ListScreen({
  state,
  update,
  goStores,
  onCreateProduct,
  onCreateDish,
}: {
  state: AppState;
  update: Update;
  goStores: () => void;
  /** « + article » : nouvel article dans le tableau (et dans la liste). */
  onCreateProduct: (name: string) => void;
  /** « + plat » : nouveau plat, ouvert dans l'onglet Plats. */
  onCreateDish: (name: string) => void;
}) {
  const { table, ranking, index } = useStore(state);
  const advice = useMemo(() => {
    const all = index >= 0 ? adviseItems(table, state.list, index, state.threshold) : adviseItems(null, state.list, 0, state.threshold);
    return new Map(all.map((a) => [a.item.id, a]));
  }, [table, state.list, index, state.threshold]);
  const storeName = table && index >= 0 ? table.stores[index] : null;
  const picked = !!state.store && storeName !== ranking[0]?.store;
  const blocks = todoBlocks(state.list);
  const done = state.list.filter((i) => i.done);
  const [showDone, setShowDone] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const setList = (fn: (l: ListItem[]) => ListItem[]) => update((s) => ({ ...s, list: fn(s.list) }));

  const [focusNew, setFocusNew] = useState(false);
  useEffect(() => {
    if (focusNew) {
      newRef.current?.focus();
      setFocusNew(false);
    }
  }, [focusNew]);

  /** Valide la ligne « Élément de liste » : un nom de plat ajoute le plat et ses ingrédients. */
  const commitDraft = (name = draft, recipe?: Recipe, keepFocus = true) => {
    const r = recipe ?? findRecipe(state.recipes, name);
    if (r) setList((l) => addRecipe(l, r));
    else if (name.trim()) setList((l) => addItem(l, name).list);
    setDraft('');
    if (keepFocus) setFocusNew(true);
  };

  const drag = useLongPressDrag(
    blocks.map((b) => b.head.id),
    (id, to) => setList((l) => moveItem(l, id, to)),
  );
  const sugg = useMemo(() => suggest(draft, state.prices, state.recipes), [draft, state.prices, state.recipes]);
  const flat = blocks.flatMap((b) => [b.head, ...b.children]);

  // Rangement par rayon : les ingrédients des plats vont dans leur rayon (la ligne du plat se coche
  // seule quand ils sont tous pris) ; un article en cours d'édition garde son rayon.
  const byAisle = state.byAisle;
  const order = useMemo(() => fullOrder(state.aisles, table), [state.aisles, table]);
  const editAisle = useRef<{ id: string; aisle: string } | null>(null);
  const dishName = new Map(state.list.filter((i) => i.dish).map((i) => [i.id, i.name]));
  const aisleGroups = useMemo(() => {
    if (!byAisle) return [];
    const items = flat.filter((i) => !i.dish || !flat.some((c) => c.parent === i.id));
    return groupByAisle(
      items,
      (i) => (editAisle.current?.id === i.id ? editAisle.current.aisle : i.dish ? 'Plats' : aisleOf(i.name, table, order)),
      ['Plats', ...order],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byAisle, state.list, table, order, editId]);

  // Export : les articles à prendre, dans l'ordre affiché (sans les lignes de plat qui ont des ingrédients).
  const [copied, setCopied] = useState<boolean | null>(null);
  const exportList = async () => {
    const items = byAisle ? aisleGroups.flatMap((g) => g.items) : flat.filter((i) => !i.dish || !flat.some((c) => c.parent === i.id));
    const ok = await copyText(listText(items.map((i) => i.name)));
    setCopied(ok);
    setTimeout(() => setCopied(null), 1800);
  };

  const card = (item: ListItem) => (
    <TodoCard
      key={item.id}
      a={advice.get(item.id)!}
      storeName={storeName}
      from={byAisle && item.parent ? dishName.get(item.parent) : undefined}
      editing={editId === item.id}
      onEdit={() => {
        if (drag.justDropped()) return;
        editAisle.current = { id: item.id, aisle: aisleOf(item.name, table, order) };
        setEditId(item.id);
      }}
      onStopEdit={() => {
        if (editAisle.current?.id === item.id) editAisle.current = null;
        setEditId((x) => (x === item.id ? null : x));
        if (!item.name.trim()) setList((l) => removeItem(l, item.id));
      }}
      onRename={(name) => setList((l) => l.map((x) => (x.id === item.id ? { ...x, name } : x)))}
      onEnter={() => {
        if (byAisle) {
          // Par rayon, la nouvelle ligne se tape en bas (elle ira dans son rayon).
          setEditId(null);
          setFocusNew(true);
          return;
        }
        // Comme Keep : Entrée ouvre une ligne vide juste en dessous (dans le plat si on y est).
        const res = insertAfter(state.list, item.id);
        setList(() => res.list);
        setEditId(res.id);
      }}
      onBackspaceEmpty={() => {
        const i = flat.findIndex((x) => x.id === item.id);
        setList((l) => removeItem(l, item.id));
        if (i > 0 && !byAisle) setEditId(flat[i - 1].id);
        else setFocusNew(true);
      }}
      onToggle={() => setList((l) => toggleItem(l, item.id))}
      onDelete={() => setList((l) => removeItem(l, item.id))}
    />
  );

  return (
    <>
      <header className="header">
        <h1 className="title">Courses</h1>
        {storeName && blocks.length > 0 && (
          <button className="store-box" onClick={goStores}>
            <span className="store-box__label">{picked ? 'Magasin choisi' : 'Magasin conseillé'}</span>
            <span className="store-box__name">{storeName}</span>
          </button>
        )}
      </header>

      {blocks.length > 0 && (
        <div className="list-tools">
        <div className="seg" role="group" aria-label="Rangement">
          <button className={byAisle ? 'seg__btn seg__btn--on' : 'seg__btn'} onClick={() => update((s) => ({ ...s, byAisle: true }))}>
            Par rayon
          </button>
          <button className={!byAisle ? 'seg__btn seg__btn--on' : 'seg__btn'} onClick={() => update((s) => ({ ...s, byAisle: false }))}>
            Mon ordre
          </button>
        </div>
        <button className="pill pill--sm" onClick={() => void exportList()}>
          {copied === true ? 'Copié ✓' : copied === false ? 'Copie impossible' : 'Copier la liste'}
        </button>
        </div>
      )}

      <div className="cards" ref={drag.containerRef}>
        {byAisle
          ? aisleGroups.map((g) => (
              <section key={g.aisle} className="cards">
                <h2 className="aisle">{g.aisle}</h2>
                {g.items.map(card)}
              </section>
            ))
          : blocks.map((b) => (
              <div key={b.head.id} className="block" data-row={b.head.id} style={drag.styleFor(b.head.id)} onPointerDown={(e) => drag.press(e, b.head.id)}>
                {card(b.head)}
                {b.children.map(card)}
              </div>
            ))}

        <label className="card-new">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <circle cx="13" cy="13" r="12" fill="currentColor" />
            <path d="M13 7v12M7 13h12" stroke="var(--bg)" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <input
            ref={newRef}
            className="card-input"
            placeholder="Élément de liste"
            value={draft}
            enterKeyHint="next"
            autoCapitalize="none"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDraft();
              }
            }}
            onBlur={() => draft.trim() && commitDraft(draft, undefined, false)}
          />
        </label>
        {(sugg.items.length > 0 || sugg.canCreate) && (
          <div className="suggest">
            {sugg.items.map((s) => (
              <button
                key={(s.recipe ? 'r:' : 'p:') + s.name}
                className="suggest__row"
                // mousedown : avant le blur du champ, qui validerait le texte tapé.
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitDraft(s.name, s.recipe);
                }}
              >
                {s.recipe && <span className="tag">plat</span>}
                {s.name}
                {s.recipe && <span className="muted"> · {s.recipe.ingredients.map((g) => g.name).join(', ')}</span>}
              </button>
            ))}
            {sugg.canCreate && (
              <div className="suggest__create">
                <button
                  className="create create--item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onCreateProduct(draft.trim());
                    setDraft('');
                    setFocusNew(true);
                  }}
                >
                  + article « {draft.trim()} »
                </button>
                <button
                  className="create create--dish"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const name = draft.trim();
                    setDraft('');
                    onCreateDish(name);
                  }}
                >
                  + plat « {draft.trim()} »
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {done.length > 0 && (
        <section className="basket">
          <button className="basket__toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
            <svg className={showDone ? 'chev chev--open' : 'chev'} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="basket__text">
              Dans le panier ({done.filter((i) => !i.dish).length}){showDone ? '' : ` : ${done.filter((i) => !i.dish).map((i) => i.name).join(', ')}`}
            </span>
          </button>
          {showDone && (
            <div className="cards">
              {done.map((i) => (
                <div key={i.id} className={`card card--done${i.parent && done.some((d) => d.id === i.parent) ? ' card--child' : ''}`}>
                  <button className="tick tick--on" aria-label="Décocher" onClick={() => setList((l) => toggleItem(l, i.id))}>
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                      <path d="M2 7l3.5 3.5L12 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {i.dish && <span className="tag">plat</span>}
                  <span className="card__name">{i.name}</span>
                  <button className="icon-btn" aria-label="Supprimer" onClick={() => setList((l) => removeItem(l, i.id))}>
                    ×
                  </button>
                </div>
              ))}
              <button className="link" onClick={() => setList((l) => l.filter((i) => !i.done))}>
                Vider le panier
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function TodoCard(props: {
  a: ItemAdvice;
  storeName: string | null;
  /** Par rayon : plat dont vient l'ingrédient. */
  from?: string;
  editing: boolean;
  onEdit: () => void;
  onStopEdit: () => void;
  onRename: (name: string) => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { a, storeName } = props;
  const item = a.item;
  const show = !!storeName && !!item.name.trim() && !item.dish;
  const elsewhere = a.cheapestStores.join(', ');
  const child = !!item.parent && !props.from;
  const cls = `card${item.dish ? ' card--dish' : ''}${child ? ' card--child' : ''}${props.editing ? ' card--edit' : ''}`;
  return (
    <div className={cls}>
      <button className="tick" aria-label="Cocher" onClick={props.onToggle} />
      <div className="card__body">
        <div className="card__line">
          {item.dish && <span className="tag">plat</span>}
          {props.editing ? (
            <input
              autoFocus
              className="card-input"
              value={item.name}
              enterKeyHint="next"
              onBlur={props.onStopEdit}
              onChange={(e) => props.onRename(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  props.onEnter();
                } else if (e.key === 'Backspace' && !item.name) {
                  e.preventDefault();
                  props.onBackspaceEmpty();
                }
              }}
            />
          ) : (
            <button className="card__name" onClick={props.onEdit}>
              {item.name}
            </button>
          )}
        </div>
        {props.from && <span className="card__from">pour {props.from}</span>}
        {show && a.status === 'best' && (
          <span className="chip chip--best">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 1v8M2.5 5.5L6 9l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Le moins cher
          </span>
        )}
        {show && a.status === 'tooExpensive' && (
          <span className="chip chip--bad">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Pas ici · {elsewhere} {euro.format(a.minPrice!)}
          </span>
        )}
        {show && a.status === 'absent' && (
          <span className="card__note">
            {a.notSold ? 'Pas dans ce magasin' : 'Pas de prix ici'} · {elsewhere} {euro.format(a.minPrice!)}
          </span>
        )}
      </div>
      {props.editing ? (
        <button className="icon-btn" aria-label="Supprimer" onMouseDown={(e) => e.preventDefault()} onClick={props.onDelete}>
          ×
        </button>
      ) : (
        show && a.price != null && <span className={a.status === 'tooExpensive' ? 'card__price card__price--bad' : 'card__price'}>{euro.format(a.price)}</span>
      )}
    </div>
  );
}

/**
 * Déplacer un bloc (article, ou plat avec ses ingrédients) par appui long, comme Keep : après
 * 350 ms sans bouger, le bloc suit le doigt et les autres s'écartent ; un mouvement avant ce délai
 * laisse défiler la page.
 */
function useLongPressDrag(ids: string[], onDrop: (id: string, to: number) => void) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; from: number; dy: number; to: number; height: number; mids: number[] } | null>(null);
  const dropped = useRef(0);

  const press = (e: React.PointerEvent, id: string) => {
    if ((e.target as HTMLElement).closest('.tick, .icon-btn, input')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let started = false;
    let current: { from: number; mids: number[] } | null = null;
    const timer = window.setTimeout(() => {
      const rows = Array.from(containerRef.current?.querySelectorAll<HTMLElement>(':scope > [data-row]') ?? []);
      const from = ids.indexOf(id);
      if (from < 0 || !rows[from]) return cleanup();
      started = true;
      const rects = rows.map((r) => r.getBoundingClientRect());
      current = { from, mids: rects.map((r) => r.top + r.height / 2) };
      navigator.vibrate?.(15);
      setDrag({ id, from, dy: 0, to: from, height: rects[from].height + 8, mids: current.mids });
    }, 350);
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cleanup();
        return;
      }
      const dy = ev.clientY - y0;
      const c = current!;
      const center = c.mids[c.from] + dy;
      const to = Math.max(0, Math.min(ids.length - 1, c.mids.filter((m, i) => i !== c.from && m < center).length));
      setDrag((d) => (d ? { ...d, dy, to } : d));
    };
    // Pendant le geste, la page ne défile pas.
    const block = (ev: TouchEvent) => started && ev.cancelable && ev.preventDefault();
    const up = () => {
      if (started) {
        dropped.current = Date.now();
        setDrag((d) => {
          if (d && d.to !== d.from) onDrop(d.id, d.to);
          return null;
        });
      }
      cleanup();
    };
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchmove', block);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchmove', block, { passive: false });
  };

  const styleFor = (id: string): React.CSSProperties | undefined => {
    if (!drag) return undefined;
    const i = ids.indexOf(id);
    if (id === drag.id) return { transform: `translateY(${drag.dy}px) scale(1.02)`, zIndex: 2, position: 'relative', filter: 'drop-shadow(0 10px 14px rgba(43,42,38,0.22))' };
    let shift = 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -drag.height;
    if (drag.from > drag.to && i < drag.from && i >= drag.to) shift = drag.height;
    return { transform: shift ? `translateY(${shift}px)` : undefined, transition: 'transform 120ms' };
  };

  /** Vrai juste après un déplacement : le relâchement ne doit pas ouvrir l'édition. */
  const justDropped = () => Date.now() - dropped.current < 300;

  return { containerRef, press, styleFor, justDropped };
}
