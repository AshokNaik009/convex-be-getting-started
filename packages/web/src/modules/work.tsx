/**
 * Work modules: Dashboard, Alerts, Checks.
 *
 * These are the analyst's day. Everything here reads a computed verdict and
 * writes a recorded decision — the two are never merged, so the system can
 * always show what it said as well as what the firm did about it.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Chip,
  EvidenceCard,
  Label,
  StatusChip,
  VerdictPanel,
} from '../components';
import {
  DETECTED_AT,
  book,
  derivedActions,
  entityName,
  entityOf,
  newConflicts,
  scanBook,
  tally,
  toAlertRecord,
} from '../engine';
import type { DerivedAction } from '../engine';
import { useApp } from '../state';
import {
  addDispute,
  addSuppression,
  decideCheck,
  reconcileAlerts,
  updateAlert,
} from '../store';
import type { AlertRecord } from '../../../core/src/index.js';

const nf = new Intl.NumberFormat('en-US');

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export function Dashboard() {
  const { state, firm, before, after, go, user } = useApp();

  const scan = useMemo(() => scanBook(after, firm), [after, firm]);
  const t = tally(scan);
  const created = useMemo(() => newConflicts(before, after, firm), [before, after, firm]);
  const actions = useMemo(() => derivedActions(before, after, firm, state), [before, after, firm, state]);

  const alertById = new Map(state.alerts.map((a) => [a.id, a]));
  const mine = actions.filter((a) => {
    const row = alertById.get(a.key);
    return a.affectedMatterIds.length > 0 && (row?.status ?? 'open') !== 'resolved';
  });
  const undecided = state.checks.filter((c) => !c.decision);

  return (
    <div className="module">
      <div className="module-head">
        <Label>as of {DETECTED_AT}</Label>
        <h1>Good morning{user ? `, ${user.name.split(' ').slice(-1)[0]}` : ''}.</h1>
        <p>
          {created.length === 0
            ? 'No conflict has been created by a corporate action since the last pass. The book below is what already existed.'
            : `${created.length} conflict${created.length === 1 ? '' : 's'} in your book ${created.length === 1 ? 'was' : 'were'} not ${created.length === 1 ? 'a conflict' : 'conflicts'} when you opened those matters.`}
        </p>
      </div>

      <div className="strip">
        <div>
          <div className="v">{t.hard}</div>
          <div className="k t-label">hard conflicts</div>
        </div>
        <div>
          <div className="v">{t.possible}</div>
          <div className="k t-label">possible</div>
        </div>
        <div>
          <div className="v">{mine.length}</div>
          <div className="k t-label">alerts needing triage</div>
        </div>
        <div>
          <div className="v">{undecided.length}</div>
          <div className="k t-label">checks awaiting a decision</div>
        </div>
      </div>

      {created.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <h2 className="t-feature" style={{ marginBottom: 4 }}>Created since {book.meta.cutoff}</h2>
          <p className="t-caption muted" style={{ marginTop: 0 }}>
            Ownership moved and the verdict changed with it.
          </p>
          <table className="table">
            <thead>
              <tr><th>Client</th><th>Matter</th><th>Change</th><th className="shrink">Lead</th></tr>
            </thead>
            <tbody>
              {created.map((c) => (
                <tr key={c.matter.id} className="clickable"
                  onClick={() => go({ module: 'entities', id: c.clientId })}>
                  <td>{entityName(c.clientId)}</td>
                  <td className="muted">{c.matter.name}</td>
                  <td><Chip kind="hard">{c.from} → {c.to}</Chip></td>
                  <td className="shrink muted">{c.matter.leadPartner}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section style={{ marginTop: 40 }}>
        <h2 className="t-feature" style={{ marginBottom: 4 }}>Your queue</h2>
        <p className="t-caption muted" style={{ marginTop: 0 }}>
          Alerts that reach at least one open matter.
        </p>
        {mine.length === 0 ? (
          <div className="empty">Nothing waiting. Every alert touching a matter has been resolved.</div>
        ) : (
          <table className="table">
            <thead>
              <tr><th>New ultimate owner</th><th>Entities</th><th>Matters</th><th className="num">Exposure</th><th className="shrink">Status</th></tr>
            </thead>
            <tbody>
              {mine.slice(0, 8).map((a) => (
                <tr key={a.key} className="clickable" onClick={() => go({ module: 'alerts', id: a.key })}>
                  <td>{entityName(a.newUltimateOwner)}</td>
                  <td className="muted">{a.entityIds.length}</td>
                  <td className="muted">{a.affectedMatterIds.length}</td>
                  <td className="num">{a.exposureDays ?? '—'}d</td>
                  <td className="shrink">
                    <Chip>{alertById.get(a.key)?.status ?? 'open'}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

export function Alerts() {
  const { state, firm, before, after, route, go, mutate } = useApp();
  const actions = useMemo(() => derivedActions(before, after, firm, state), [before, after, firm, state]);

  // Reconcile derived actions into stored rows once they are known. Existing
  // rows keep their triage state; only genuinely new actions are inserted.
  useEffect(() => {
    const derivedIds = new Set(actions.map((a) => a.key));
    const knownIds = new Set(state.alerts.map((a) => a.id));
    const changed =
      derivedIds.size !== knownIds.size || [...derivedIds].some((id) => !knownIds.has(id));
    if (changed) mutate((s) => reconcileAlerts(s, actions.map(toAlertRecord)));
  }, [actions, state.alerts, mutate]);

  const selected = route.module === 'alerts' ? route.id : undefined;
  if (selected) {
    const action = actions.find((a) => a.key === selected);
    if (action) return <AlertDetail action={action} />;
  }

  const rows = state.alerts;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const [filter, setFilter] = useState<'needs-triage' | 'recorded' | 'resolved' | 'all'>('needs-triage');

  const shown = actions.filter((a) => {
    const row = byId.get(a.key);
    const status = row?.status ?? 'open';
    if (filter === 'all') return true;
    if (filter === 'resolved') return status === 'resolved';
    if (filter === 'recorded') return a.affectedMatterIds.length === 0;
    return a.affectedMatterIds.length > 0 && status !== 'resolved';
  });

  const counts = {
    'needs-triage': actions.filter((a) => a.affectedMatterIds.length > 0 && (byId.get(a.key)?.status ?? 'open') !== 'resolved').length,
    recorded: actions.filter((a) => a.affectedMatterIds.length === 0).length,
    resolved: actions.filter((a) => byId.get(a.key)?.status === 'resolved').length,
    all: actions.length,
  };

  return (
    <div className="module">
      <div className="module-head">
        <Label>monitoring</Label>
        <h1>Alerts</h1>
        <p>
          One alert per corporate action, not per entity. An acquisition high in a large
          group produces one alert naming every entity and matter beneath it.
        </p>
      </div>

      <div className="toolbar" style={{ marginBottom: 16 }}>
        {(['needs-triage', 'recorded', 'resolved', 'all'] as const).map((f) => (
          <button
            key={f}
            className="btn-outline"
            style={filter === f ? { background: 'var(--primary)', color: '#fff', borderColor: 'var(--primary)' } : undefined}
            onClick={() => setFilter(f)}
          >
            {f.replace('-', ' ')} · {counts[f]}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="empty">No alerts in this view.</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>New ultimate owner</th><th>Occurred</th><th className="num">Entities</th>
              <th className="num">Matters</th><th className="num">Exposure</th><th className="shrink">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => {
              const row = byId.get(a.key);
              return (
                <tr key={a.key} className="clickable" onClick={() => go({ module: 'alerts', id: a.key })}>
                  <td>{entityName(a.newUltimateOwner)}</td>
                  <td className="muted">{(a.occurredAt ?? '').slice(0, 10) || '—'}</td>
                  <td className="num">{a.entityIds.length}</td>
                  <td className="num">{a.affectedMatterIds.length}</td>
                  <td className="num">{a.exposureDays ?? '—'}d</td>
                  <td className="shrink">
                    {a.affectedMatterIds.length === 0
                      ? <Chip>recorded only</Chip>
                      : <Chip kind={row?.status === 'resolved' ? 'clear' : 'possible'}>{row?.status ?? 'open'}</Chip>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AlertDetail({ action }: { action: DerivedAction }) {
  const { state, user, go, mutate, firm } = useApp();
  const row: AlertRecord | undefined = state.alerts.find((a) => a.id === action.key);
  const status = row?.status ?? 'open';
  const [mode, setMode] = useState<'none' | 'dispute' | 'resolve'>('none');
  const [relId, setRelId] = useState(action.edges[0]?.id ?? '');
  const [reason, setReason] = useState('');

  const derived = action.entityIds.filter(
    (id) => !action.edges.some((r) => r.fromEntityId === id),
  ).length;

  const suppressedFor = new Set(
    state.suppressions.filter((s) => s.alertId === action.key).map((s) => s.matterId),
  );

  return (
    <div className="module">
      <button className="crumb" onClick={() => go({ module: 'alerts' })}>← All alerts</button>

      <div className="module-head" style={{ marginTop: 12 }}>
        <Label>corporate action · detected {DETECTED_AT}</Label>
        <h1>{entityName(action.newUltimateOwner)} is the new ultimate owner</h1>
        <p>
          {action.entityIds.length} entit{action.entityIds.length === 1 ? 'y' : 'ies'} changed
          hands. {derived === 0
            ? 'The register named every one of them.'
            : `The register published ${action.edges.length} row${action.edges.length === 1 ? '' : 's'}; the other ${derived} changed hands with no filing naming ${derived === 1 ? 'it' : 'them'}.`}
        </p>
      </div>

      <div className="detail">
        <div>
          <div className="panel">
            <Label>blast radius</Label>
            <table className="table" style={{ marginTop: 8 }}>
              <tbody>
                {action.entityIds.map((id) => (
                  <tr key={id} className="clickable" onClick={() => go({ module: 'entities', id })}>
                    <td>{entityName(id)}</td>
                    <td className="shrink">
                      <Chip kind={action.edges.some((r) => r.fromEntityId === id) ? 'registry' : 'possible'}>
                        {action.edges.some((r) => r.fromEntityId === id) ? 'published' : 'derived'}
                      </Chip>
                    </td>
                    <td className="shrink muted">{entityOf(id)?.country}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <Label>affected matters</Label>
            {action.affectedMatterIds.length === 0 ? (
              <p className="t-caption muted" style={{ marginTop: 10, marginBottom: 0 }}>
                None. No party on any open matter sits under this action, so nothing is raised
                to an analyst. The move is still recorded against the graph — if the firm takes
                on any of these entities later, the check already knows who owns them.
              </p>
            ) : (
              <table className="table" style={{ marginTop: 8 }}>
                <tbody>
                  {action.affectedMatterIds.map((m) => (
                    <tr key={m} className="clickable" onClick={() => go({ module: 'matters', id: m })}>
                      <td>{firm.matterById.get(m)?.name ?? m}</td>
                      <td className="shrink muted">{firm.matterById.get(m)?.leadPartner}</td>
                      <td className="shrink">
                        {suppressedFor.has(m) ? <Chip>suppressed</Chip> : <Chip kind="possible">live</Chip>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {action.edges[0] && (
            <div className="panel">
              <EvidenceCard rel={action.edges[0]} />
            </div>
          )}
        </div>

        <aside>
          <div className="panel">
            <Label>this alert</Label>
            <dl className="kv" style={{ marginTop: 12 }}>
              <dt>status</dt><dd><Chip kind={status === 'resolved' ? 'clear' : 'possible'}>{status}</Chip></dd>
              <dt>occurred</dt><dd>{(action.occurredAt ?? '').slice(0, 10) || '—'}</dd>
              <dt>detected</dt><dd>{DETECTED_AT}</dd>
              <dt>exposure</dt><dd>{action.exposureDays ?? '—'} days</dd>
              <dt>assignee</dt><dd>{row?.assigneeId ? user?.name : <span className="dim">unassigned</span>}</dd>
            </dl>

            {action.affectedMatterIds.length > 0 && status !== 'resolved' && (
              <div className="stack-sm" style={{ marginTop: 16 }}>
                {status === 'open' && (
                  <button className="btn" style={{ width: '100%' }}
                    onClick={() => mutate((s) => updateAlert(s, { alertId: action.key, status: 'in-review', assigneeId: user?.id }))}>
                    Take this alert
                  </button>
                )}
                <button className="btn-outline" style={{ width: '100%' }}
                  onClick={() => setMode((m) => (m === 'resolve' ? 'none' : 'resolve'))}>
                  Resolve
                </button>
              </div>
            )}
          </div>

          {mode === 'resolve' && (
            <div className="panel">
              <Label>how did this end?</Label>
              <div className="stack-sm" style={{ marginTop: 12 }}>
                {(['actioned', 'no-conflict'] as const).map((r) => (
                  <button key={r} className="btn-outline" style={{ width: '100%' }}
                    onClick={() => {
                      mutate((s) => updateAlert(s, { alertId: action.key, status: 'resolved', resolution: r, resolvedBy: user?.id }));
                      setMode('none');
                    }}>
                    {r === 'actioned' ? 'Actioned — the firm has dealt with it' : 'No conflict after review'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* D14 — suppress and dispute are different acts with different blast
              radii, so they are two controls with their consequences printed on
              them, never one menu. */}
          {action.affectedMatterIds.length > 0 && (
            <>
              <div className="panel">
                <Label>suppress</Label>
                <p className="t-caption muted" style={{ marginTop: 8 }}>
                  Hides this alert on one matter. The graph is untouched, every other matter
                  keeps its verdict, and a further change re-raises it.
                </p>
                {action.affectedMatterIds.map((m) => (
                  <button key={m} className="btn-outline" style={{ width: '100%', marginTop: 6 }}
                    disabled={suppressedFor.has(m)}
                    onClick={() => mutate((s) => addSuppression(s, { alertId: action.key, matterId: m, raisedBy: user?.id ?? 'unknown' }))}>
                    {suppressedFor.has(m) ? `${m} · suppressed` : `Suppress for ${m}`}
                  </button>
                ))}
              </div>

              <div className="panel">
                <Label>dispute</Label>
                <p className="t-caption muted" style={{ marginTop: 8 }}>
                  Asserts an ownership edge is wrong. It leaves traversal everywhere, so
                  <strong> every matter in the book is re-checked</strong>. Requires a written
                  reason and is audit-logged.
                </p>
                <button className="btn-outline" style={{ width: '100%', marginTop: 6 }}
                  disabled={action.edges.length === 0}
                  onClick={() => setMode((m) => (m === 'dispute' ? 'none' : 'dispute'))}>
                  {mode === 'dispute' ? 'Cancel' : 'Dispute an edge'}
                </button>

                {mode === 'dispute' && (
                  <div className="stack-sm" style={{ marginTop: 12 }}>
                    <select className="input" value={relId} onChange={(e) => setRelId(e.target.value)}>
                      {action.edges.map((r) => (
                        <option key={r.id} value={r.id}>
                          {entityName(r.fromEntityId)} → {entityName(r.toEntityId)}
                        </option>
                      ))}
                    </select>
                    <textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)}
                      placeholder="Why is this edge wrong? Recorded against you and shown on every re-check." />
                    <button className="btn" style={{ width: '100%' }}
                      disabled={reason.trim().length < 8}
                      onClick={() => {
                        mutate((s) => addDispute(s, { relationshipId: relId, reason: reason.trim(), raisedBy: user?.id ?? 'unknown' }));
                        setReason('');
                        setMode('none');
                      }}>
                      Dispute and re-check the book
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Checks — recorded, not computed
// ---------------------------------------------------------------------------

export function Checks() {
  const { state, route, go } = useApp();
  const selected = route.module === 'checks' ? route.id : undefined;

  if (selected) {
    const check = state.checks.find((c) => c.id === selected);
    if (check) return <CheckDetail checkId={check.id} />;
  }

  return (
    <div className="module">
      <div className="module-head">
        <Label>intake</Label>
        <h1>Checks</h1>
        <p>
          Every check the firm has run, with what the rubric said and what a person
          decided. The verdict is never edited; the decision sits beside it.
        </p>
      </div>

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="btn" onClick={() => go({ module: 'entities' })}>Run a new check</button>
      </div>

      {state.checks.length === 0 ? (
        <div className="empty">
          No checks recorded yet. Search a company above, or run one from the Entities module.
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Company</th><th>Verdict</th><th className="num">Score</th>
              <th>Decision</th><th className="shrink">Run</th>
            </tr>
          </thead>
          <tbody>
            {state.checks.map((c) => (
              <tr key={c.id} className="clickable" onClick={() => go({ module: 'checks', id: c.id })}>
                <td>{c.entityName}</td>
                <td><StatusChip status={c.verdictStatus} /></td>
                <td className="num">{c.chainScore ?? '—'}</td>
                <td>
                  {c.decision
                    ? <Chip kind={c.decision === 'declined' ? 'hard' : undefined}>{c.decision}</Chip>
                    : <span className="dim">awaiting a decision</span>}
                </td>
                <td className="shrink muted">{c.runAt.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function CheckDetail({ checkId }: { checkId: string }) {
  const { state, user, go, mutate } = useApp();
  const check = state.checks.find((c) => c.id === checkId)!;
  const [rationale, setRationale] = useState('');

  // A decision that departs from the verdict is exactly the case a regulator
  // asks about, so it cannot be taken silently.
  const departs = (d: string) =>
    (check.verdictStatus === 'hard' && d === 'accepted') ||
    (check.verdictStatus === 'clear' && d === 'declined');

  return (
    <div className="module">
      <button className="crumb" onClick={() => go({ module: 'checks' })}>← All checks</button>

      <div className="module-head" style={{ marginTop: 12 }}>
        <Label>check · run {check.runAt.slice(0, 10)}</Label>
        <h1>{check.entityName}</h1>
      </div>

      <div className="detail">
        <div className="panel">
          <Label>what the rubric said</Label>
          <div className="row" style={{ marginTop: 12 }}>
            <StatusChip status={check.verdictStatus} />
            <span className="t-mono dim">
              chain {check.chainScore ?? '—'} · {check.thresholdVersion}
            </span>
          </div>
          <p style={{ marginTop: 16 }}>{check.reasoning || 'No adverse party matched.'}</p>
          {check.matterIds.length > 0 && (
            <div className="row" style={{ flexWrap: 'wrap', marginTop: 12 }}>
              {check.matterIds.map((m) => <Chip key={m}>{m}</Chip>)}
            </div>
          )}
        </div>

        <aside>
          <div className="panel">
            <Label>what the firm decided</Label>
            {check.decision ? (
              <dl className="kv" style={{ marginTop: 12 }}>
                <dt>decision</dt><dd><Chip kind={check.decision === 'declined' ? 'hard' : undefined}>{check.decision}</Chip></dd>
                <dt>by</dt><dd>{state.users.find((u) => u.id === check.decidedBy)?.name ?? check.decidedBy}</dd>
                <dt>at</dt><dd>{check.decidedAt?.slice(0, 10)}</dd>
                {check.rationale && <><dt>rationale</dt><dd>{check.rationale}</dd></>}
              </dl>
            ) : (
              <div className="stack-sm" style={{ marginTop: 12 }}>
                <textarea className="input" value={rationale} onChange={(e) => setRationale(e.target.value)}
                  placeholder="Rationale — required when the decision departs from the verdict." />
                {(['accepted', 'declined', 'escalated'] as const).map((d) => (
                  <button key={d} className={d === 'accepted' ? 'btn' : 'btn-outline'}
                    style={{ width: '100%' }}
                    disabled={departs(d) && rationale.trim().length < 8}
                    onClick={() => mutate((s) => decideCheck(s, {
                      checkId, decision: d, decidedBy: user?.id ?? 'unknown',
                      rationale: rationale.trim() || undefined,
                    }))}>
                    {d === 'accepted' ? 'Accept the engagement' : d === 'declined' ? 'Decline' : 'Escalate to a partner'}
                    {departs(d) && ' — needs a rationale'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
