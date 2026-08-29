import { useMemo, useState } from 'react';
import { Alerts, BookScreen, Intake, Overview } from './screens';
import { book, emptyState, slices } from './engine';
import type { AnalystState } from './engine';
import type { EntityId } from '../../core/src/index.js';

const SCREENS = [
  ['overview', 'Overview'],
  ['alerts', 'Alerts'],
  ['intake', 'Intake'],
  ['book', 'The book'],
] as const;

export default function App() {
  const [screen, setScreen] = useState<string>('overview');
  const [focusId, setFocusId] = useState<EntityId | undefined>();
  const [state, setState] = useState<AnalystState>(emptyState);

  const { before, after } = useMemo(() => slices(state), [state]);

  const goto = (next: string, entityId?: EntityId) => {
    setScreen(next);
    setFocusId(entityId);
    window.scrollTo({ top: 0 });
  };

  /** D14 — one alert, one matter. The graph is untouched. */
  const suppress = (key: string, matterId: string) =>
    setState((s) => ({ ...s, suppressed: new Set(s.suppressed).add(`${key}::${matterId}`) }));

  /** D14 — the edge leaves traversal, so every matter in the book is re-checked. */
  const dispute = (relId: string, reason: string) =>
    setState((s) => ({ ...s, disputed: new Map(s.disputed).set(relId, reason) }));

  const props = { before, after, state, suppress, dispute, goto };

  return (
    <>
      <div className="announce">
        <span>
          Demo data. Entities, ownership and citations are real GLEIF records; the firm and its
          matters are invented.
        </span>
      </div>

      <nav className="nav">
        <div className="brand">Adverse<span>.</span></div>
        <div className="nav-menu">
          {SCREENS.map(([id, label]) => (
            <button
              key={id}
              className="nav-item"
              aria-current={screen === id}
              onClick={() => goto(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="nav-right">
          <span className="t-caption dim">{state.disputed.size > 0 && `${state.disputed.size} disputed`}</span>
          <button className="btn" onClick={() => goto('intake')}>New check</button>
        </div>
      </nav>

      <main>
        {screen === 'overview' && <Overview {...props} />}
        {screen === 'alerts' && <Alerts {...props} />}
        {screen === 'intake' && <Intake {...props} focusId={focusId} />}
        {screen === 'book' && <BookScreen {...props} />}
      </main>

      <footer className="footer">
        <div className="wrap stack-lg">
          <div className="grid-2">
            <div className="stack-sm">
              <div className="t-label">Ownership moves fast</div>
              <div className="t-card" style={{ color: '#fff', maxWidth: '18ch' }}>
                The firm's relationship graph, kept true.
              </div>
            </div>
            <div className="stack-sm">
              <div className="t-label" style={{ color: 'var(--muted)' }}>Provenance</div>
              <div className="t-caption" style={{ color: 'var(--muted)' }}>
                GLEIF Level 2 relationship golden copy, published {book.meta.source.publishDate}.
                Open licence, express reuse. {book.meta.registryRows.toLocaleString()} records cited.
              </div>
              <div className="t-caption" style={{ color: 'var(--muted)' }}>{book.meta.fiction}</div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
