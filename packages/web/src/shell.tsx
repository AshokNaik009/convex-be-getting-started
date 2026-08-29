/**
 * The application shell: a persistent rail, a utility bar, and a content area.
 *
 * The rail carries counts because the analyst's first question on opening the
 * product is "what is waiting for me", and an unbadged nav makes them go and
 * look. Counts show unresolved work only — a badge that counts everything ever
 * seen stops being read within a week.
 */

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { derivedActions, entityOf, searchEntities } from './engine';
import { useApp } from './state';
import type { ModuleName, Route } from './state';
import { signOut } from './store';

const MODULES: { id: ModuleName; label: string; section?: string }[] = [
  { id: 'dashboard', label: 'Dashboard', section: 'Work' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'checks', label: 'Checks' },
  { id: 'matters', label: 'Matters', section: 'Book' },
  { id: 'entities', label: 'Entities' },
  { id: 'coverage', label: 'Coverage', section: 'Firm' },
  { id: 'settings', label: 'Settings' },
];

const initials = (name: string) =>
  name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export function Shell({ children }: { children: ReactNode }) {
  const { state, user, firm, route, go, mutate, before, after } = useApp();

  const openAlerts = useMemo(() => {
    const derived = derivedActions(before, after, firm, state);
    const byId = new Map(state.alerts.map((a) => [a.id, a]));
    // Only actions that actually reach a matter are work; the rest are recorded.
    return derived.filter(
      (d) => d.affectedMatterIds.length > 0 && (byId.get(d.key)?.status ?? 'open') !== 'resolved',
    ).length;
  }, [before, after, firm, state]);

  const undecidedChecks = state.checks.filter((c) => !c.decision).length;

  return (
    <div className="app">
      <nav className="rail">
        <div className="rail-brand">Adverse<span>.</span></div>
        <div className="rail-firm">
          <div className="name">{state.firm?.name ?? 'Your firm'}</div>
          <div className="t-micro" style={{ color: 'rgba(255,255,255,0.5)' }}>
            {firm.matters.length} open matters
          </div>
        </div>

        <div className="rail-nav">
          {MODULES.map((m) => (
            <div key={m.id}>
              {m.section && <div className="rail-section">{m.section}</div>}
              <button
                className="rail-item"
                aria-current={route.module === m.id}
                onClick={() => go({ module: m.id } as Route)}
              >
                {m.label}
                {m.id === 'alerts' && openAlerts > 0 && <span className="count">{openAlerts}</span>}
                {m.id === 'checks' && undecidedChecks > 0 && (
                  <span className="count-quiet">{undecidedChecks}</span>
                )}
              </button>
            </div>
          ))}
        </div>

        <div className="rail-foot">
          Demo data · real GLEIF records
          <br />
          <button
            className="btn-text"
            style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}
            onClick={() => mutate(signOut)}
          >
            Sign out
          </button>
        </div>
      </nav>

      <div>
        <header className="topbar">
          <GlobalSearch />
          <div className="spacer" />
          {user && (
            <>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 13 }}>{user.name}</div>
                <div className="t-micro dim" style={{ textTransform: 'capitalize' }}>{user.role}</div>
              </div>
              <div className="avatar">{initials(user.name)}</div>
            </>
          )}
        </header>
        <div>{children}</div>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const { go } = useApp();
  const [q, setQ] = useState('');
  const results = useMemo(() => searchEntities(q, 7), [q]);

  return (
    <div className="search">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search companies in the graph…"
        aria-label="Search companies"
      />
      {results.length > 0 && (
        <div className="results">
          {results.map((r) => (
            <button
              key={r.entity.id}
              onClick={() => { go({ module: 'entities', id: r.entity.id }); setQ(''); }}
            >
              {r.entity.legalName}
              <span className="t-micro dim" style={{ marginLeft: 8 }}>
                {entityOf(r.entity.id)?.country}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
