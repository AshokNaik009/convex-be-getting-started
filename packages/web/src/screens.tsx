import { useMemo, useState } from 'react';
import {
  Chip,
  EvidenceCard,
  FamilyTree,
  Label,
  RoleList,
  Stat,
  StatusChip,
  TriageControls,
  VerdictPanel,
} from './components';
import {
  DETECTED_AT,
  alertsFor,
  book,
  checkEntity,
  coverage,
  entityName,
  entityOf,
  newConflicts,
  ownerOf,
  scanBook,
  searchEntities,
  tally,
  treeFor,
} from './engine';
import type { AnalystState, Alert } from './engine';
import type { EntityId, GraphSlice } from '../../core/src/index.js';

interface ScreenProps {
  before: GraphSlice;
  after: GraphSlice;
  state: AnalystState;
  suppress: (key: string, matterId: string) => void;
  dispute: (relId: string, reason: string) => void;
  goto: (screen: string, entityId?: EntityId) => void;
}

const nf = new Intl.NumberFormat('en-US');

// ---------------------------------------------------------------------------
// 1. Overview — the question no firm can currently answer.
// ---------------------------------------------------------------------------

export function Overview({ before, after, goto }: ScreenProps) {
  const created = useMemo(() => newConflicts(before, after), [before, after]);
  const now = useMemo(() => tally(scanBook(after)), [after]);
  const cov = useMemo(() => coverage(after), [after]);
  const alerts = useMemo(() => alertsFor(before, after, { suppressed: new Set(), disputed: new Map() }), [before, after]);

  return (
    <>
      <section className="section">
        <div className="wrap stack-lg">
          <Label>monitoring · {book.matters.length} open matters · as of {DETECTED_AT}</Label>
          <h1 className="t-hero" style={{ maxWidth: '16ch' }}>
            You have {created.length === 0 ? 'no' : created.length} conflict
            {created.length === 1 ? '' : 's'} in your book that {created.length === 1 ? 'was' : 'were'} not
            {created.length === 1 ? ' a conflict' : ' conflicts'} when you opened those matters.
          </h1>
          <p className="t-lead muted" style={{ maxWidth: '58ch' }}>
            Every conflicts check the firm has ever run was correct on the day it ran. Adverse
            re-runs them against the register as ownership moves, and reports only what changed.
          </p>
          <div className="row">
            <button className="btn" onClick={() => goto('alerts')}>Review the alerts</button>
            <button className="btn-text" onClick={() => goto('intake')}>Run an intake check</button>
          </div>
        </div>
      </section>

      {created.length > 0 && (
        <section className="section band-green">
          <div className="wrap stack-lg">
            <Label>created since {book.meta.cutoff}</Label>
            <div className="rows" style={{ borderColor: 'rgba(255,255,255,0.2)' }}>
              {created.map((c) => (
                <button
                  key={c.matter.id}
                  className="rowitem"
                  style={{ borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
                  onClick={() => goto('intake', c.clientId)}
                >
                  <div>
                    <div className="t-feature">{entityName(c.clientId)}</div>
                    <div className="t-caption" style={{ opacity: 0.75 }}>
                      {c.matter.name} · {c.matter.leadPartner} · opened {c.matter.openedAt}
                    </div>
                  </div>
                  <Chip kind="on-dark">{c.from} → {c.to}</Chip>
                  <span className="t-mono" style={{ opacity: 0.75 }}>{c.matter.id}</span>
                </button>
              ))}
            </div>
            <p className="t-caption" style={{ opacity: 0.75, maxWidth: '62ch' }}>
              Nobody planted these. Roles were assigned to entities drawn at random from the book
              and never checked for collisions, so anything found here is a property of real
              ownership data.
            </p>
          </div>
        </section>
      )}

      <section className="section">
        <div className="wrap stack-lg">
          <div className="grid-3">
            <Stat value={now.hard} label="hard conflicts in the book" sub="blocking an engagement letter today" />
            <Stat value={now.possible} label="possible, needing an analyst" sub="chain scores 2 or below" />
            <Stat value={alerts.length} label="corporate actions detected" sub={`ownership moved since ${book.meta.cutoff}`} />
          </div>
          <hr style={{ border: 0, borderTop: '1px solid var(--hairline)' }} />
          <div className="grid-3">
            <Stat value={nf.format(cov.total)} label="entities in the graph" sub={`${book.meta.groups} real corporate groups`} />
            <Stat value={nf.format(book.meta.registryRows)} label="registry records cited" sub="every edge carries its source row" />
            <Stat value={cov.stale} label="lapsed edges, none retracted" sub="a filer stopping is not ownership ending" />
          </div>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// 2. Alerts — one alert per corporate action (D6), never per entity.
// ---------------------------------------------------------------------------

export function Alerts({ before, after, state, suppress, dispute, goto }: ScreenProps) {
  const alerts = useMemo(() => alertsFor(before, after, state), [before, after, state]);
  const [openKey, setOpenKey] = useState<string | null>(alerts[0]?.key ?? null);

  return (
    <section className="section">
      <div className="wrap stack-lg">
        <div className="row-between">
          <div>
            <Label>monitoring</Label>
            <h1 className="t-section" style={{ marginTop: 12 }}>
              {alerts.length} corporate action{alerts.length === 1 ? '' : 's'} moved ownership under your book
            </h1>
          </div>
        </div>
        <p className="t-lead muted" style={{ maxWidth: '64ch', margin: 0 }}>
          Alerts are keyed to the action, not the entity. One acquisition high in a large group
          produces one alert naming every entity and matter beneath it.
        </p>

        <div className="rows">
          {alerts.map((a) => (
            <AlertRow
              key={a.key}
              alert={a}
              open={openKey === a.key}
              onToggle={() => setOpenKey((k) => (k === a.key ? null : a.key))}
              state={state}
              suppress={suppress}
              dispute={dispute}
              goto={goto}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function AlertRow({
  alert,
  open,
  onToggle,
  state,
  suppress,
  dispute,
  goto,
}: {
  alert: Alert;
  open: boolean;
  onToggle: () => void;
  state: AnalystState;
  suppress: (key: string, matterId: string) => void;
  dispute: (relId: string, reason: string) => void;
  goto: (s: string, id?: EntityId) => void;
}) {
  const visibleMatters = alert.affectedMatterIds.filter(
    (m) => !state.suppressed.has(`${alert.key}::${m}`),
  );
  // Entities that changed ultimate owner without the register naming them. This is
  // the transitive half of D6 and the only number on this panel that is derived
  // rather than read, so it is never stated unless it is actually non-zero.
  const derived = alert.entityIds.filter(
    (id) => !alert.edges.some((r) => r.fromEntityId === id),
  ).length;

  return (
    <>
      <button className="rowitem" onClick={onToggle} aria-expanded={open}>
        <div>
          <div className="t-feature">{entityName(alert.newUltimateOwner)}</div>
          <div className="t-caption muted">
            new ultimate owner of {alert.entityIds.length} entit
            {alert.entityIds.length === 1 ? 'y' : 'ies'} · {visibleMatters.length} matter
            {visibleMatters.length === 1 ? '' : 's'} affected
          </div>
        </div>
        <div className="row">
          {alert.exposureDays !== undefined && (
            <Chip kind="possible">{alert.exposureDays}d exposure</Chip>
          )}
          <Chip>{(alert.occurredAt ?? '').slice(0, 10) || 'undated'}</Chip>
        </div>
        <span className="t-mono dim">{open ? '−' : '+'}</span>
      </button>

      {open && (
        <div className="band-green" style={{ borderRadius: 'var(--r-lg)', padding: 40, margin: '24px 0' }}>
          <div className="stack-lg">
            <div className="grid-3">
              <div>
                <Label>occurred</Label>
                <div className="t-feature" style={{ marginTop: 8 }}>
                  {(alert.occurredAt ?? '').slice(0, 10) || '—'}
                </div>
              </div>
              <div>
                <Label>detected</Label>
                <div className="t-feature" style={{ marginTop: 8 }}>{DETECTED_AT}</div>
              </div>
              <div>
                <Label>exposure window</Label>
                <div className="t-feature" style={{ marginTop: 8 }}>
                  {alert.exposureDays ?? '—'} days
                </div>
              </div>
            </div>

            <div>
              <Label>
                blast radius — {alert.entityIds.length} entities changed ultimate owner
              </Label>
              <div className="rows" style={{ borderColor: 'rgba(255,255,255,0.2)', marginTop: 12 }}>
                {alert.entityIds.map((id) => {
                  const published = alert.edges.some((r) => r.fromEntityId === id);
                  return (
                    <button
                      key={id}
                      className="rowitem"
                      style={{ borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
                      onClick={() => goto('intake', id)}
                    >
                      <span>{entityName(id)}</span>
                      <Chip kind="on-dark">
                        {published ? 'published by the register' : 'derived — the register said nothing'}
                      </Chip>
                      <span className="t-mono" style={{ opacity: 0.6 }}>{entityOf(id)?.country}</span>
                    </button>
                  );
                })}
              </div>
              <p className="t-caption" style={{ opacity: 0.75, marginTop: 12 }}>
                {derived === 0 ? (
                  <>
                    The register named every entity in this action. Nothing here had to be
                    derived.
                  </>
                ) : (
                  <>
                    The register published {alert.edges.length} row
                    {alert.edges.length === 1 ? '' : 's'}. The other {derived} entit
                    {derived === 1 ? 'y' : 'ies'} changed hands with no filing naming{' '}
                    {derived === 1 ? 'it' : 'them'} — the miss this product exists to catch.
                  </>
                )}
              </p>
            </div>

            {alert.edges[0] && (
              <div className="card-on-dark">
                <EvidenceCard rel={alert.edges[0]} />
              </div>
            )}

            <div>
              <Label>affected matters</Label>
              {alert.affectedMatterIds.length === 0 ? (
                <p className="t-caption" style={{ opacity: 0.75, marginTop: 12, maxWidth: '58ch' }}>
                  None. No party on any open matter sits under this action, so nothing is raised to
                  an analyst. The move is still recorded against the graph — if the firm takes on
                  any of these entities later, the check already knows who owns them.
                </p>
              ) : (
                <div className="row" style={{ flexWrap: 'wrap', marginTop: 12 }}>
                  {alert.affectedMatterIds.map((m) => {
                    const isSuppressed = state.suppressed.has(`${alert.key}::${m}`);
                    return (
                      <span key={m} style={{ opacity: isSuppressed ? 0.4 : 1 }}>
                        <Chip kind="on-dark">
                          {m}{isSuppressed ? ' · suppressed' : ''}
                        </Chip>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Triage is for alerts that reached someone. An action touching no
                matter has nothing to suppress and no verdict to dispute. */}
            {alert.affectedMatterIds.length > 0 && (
              <TriageControls
                suppressed={visibleMatters.length === 0}
                onSuppress={() => {
                  for (const m of alert.affectedMatterIds) suppress(alert.key, m);
                }}
                onDispute={dispute}
                edges={alert.edges}
                disputedIds={new Set(state.disputed.keys())}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// 3. Intake — one prospective client against the whole book.
// ---------------------------------------------------------------------------

export function Intake({ after, focusId, goto }: ScreenProps & { focusId?: EntityId }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<EntityId | undefined>(focusId);
  const results = useMemo(() => searchEntities(query), [query]);
  const active = selected ?? focusId;

  const verdict = useMemo(() => (active ? checkEntity(active, after) : undefined), [active, after]);
  const tree = useMemo(() => (active ? treeFor(after, active) : undefined), [active, after]);
  const adverseIds = useMemo(
    () => new Set(book.parties.filter((p) => p.role === 'adverse').map((p) => p.entityId)),
    [],
  );

  return (
    <section className="section">
      <div className="wrap stack-lg">
        <div>
          <Label>intake</Label>
          <h1 className="t-section" style={{ marginTop: 12, maxWidth: '20ch' }}>
            Check a prospective client against the firm's book.
          </h1>
        </div>

        <div style={{ maxWidth: 640 }} className="stack-sm">
          <input
            className="input"
            placeholder="Company legal name"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelected(undefined); }}
          />
          {results.length > 0 && !selected && (
            <div className="rows">
              {results.map((r) => (
                <button key={r.entity.id} className="rowitem" onClick={() => { setSelected(r.entity.id); setQuery(r.entity.legalName); }}>
                  <span>{r.entity.legalName}</span>
                  <Chip>{r.entity.country}</Chip>
                  <span className="t-mono dim">{r.score.toFixed(2)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {active && verdict && (
          <div className="grid-2" style={{ alignItems: 'start', gap: 40 }}>
            <div className="card-stone">
              <VerdictPanel verdict={verdict} name={entityName(active)} />
            </div>
            <div className="stack">
              <div>
                <Label>ultimate owner</Label>
                <div className="t-feature" style={{ marginTop: 8 }}>
                  {entityName(ownerOf(after, active).ultimateOwner)}
                </div>
              </div>
              <div>
                <Label>family tree</Label>
                <div className="tree" style={{ marginTop: 12 }}>
                  {tree && <FamilyTree node={tree} focusId={active} adverseIds={adverseIds} />}
                </div>
              </div>
              <div>
                <Label>this entity's roles in the book</Label>
                <div style={{ marginTop: 12 }}><RoleList entityId={active} /></div>
              </div>
            </div>
          </div>
        )}

        {!active && (
          <p className="t-lead muted" style={{ maxWidth: '56ch' }}>
            Search any of the {nf.format(book.entities.length)} companies in the graph. The check
            runs against every party on every open matter, following ownership in both directions.
          </p>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 4. Book — coverage as a measured query, never a chosen metric.
// ---------------------------------------------------------------------------

export function BookScreen({ after, goto }: ScreenProps) {
  const cov = useMemo(() => coverage(after), [after]);
  const reg = book.meta.register;
  const scan = useMemo(() => scanBook(after), [after]);
  const t = tally(scan);
  const [filter, setFilter] = useState<'hard' | 'possible' | 'clear'>('hard');
  const shown = scan.filter((v) => v.verdict.status === filter);

  return (
    <>
      <section className="section">
        <div className="wrap stack-lg">
          <div>
            <Label>the book</Label>
            <h1 className="t-section" style={{ marginTop: 12, maxWidth: '22ch' }}>
              {nf.format(cov.total)} entities, {book.meta.groups} real corporate groups,{' '}
              {book.matters.length} open matters.
            </h1>
          </div>

          <div className="grid-3">
            <div className="card-stone stack-sm">
              <Label>registry coverage, register-wide</Label>
              <div className="t-card">{(reg.ratio * 100).toFixed(1)}%</div>
              <div className="meter"><i style={{ width: `${Math.max(reg.ratio * 100, 0.6)}%` }} /></div>
              <p className="t-caption muted" style={{ margin: 0 }}>
                {nf.format(reg.withAnyParent)} of {nf.format(reg.leiRecords)} LEI holders have a
                discoverable parent. The other {(100 - reg.ratio * 100).toFixed(1)}% are dark: no
                register describes who owns them, anywhere.
              </p>
            </div>
            <div className="card-stone stack-sm">
              <Label>ultimate-parent claims</Label>
              <div className="t-card">{cov.ultimateOnly}</div>
              <p className="t-caption muted" style={{ margin: 0 }}>
                Edges where the register names the top of a group without naming a direct parent.
                Traversal uses them only to bridge a gap in the published chain.
              </p>
            </div>
            <div className="card-stone stack-sm">
              <Label>lapsed, decaying</Label>
              <div className="t-card">{cov.stale}</div>
              <p className="t-caption muted" style={{ margin: 0 }}>
                The filer stopped re-certifying. Ownership did not end, so the edge stays in
                traversal at a reduced score and is never retracted.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section-sm">
        <div className="wrap">
          <div className="card" style={{ borderColor: 'var(--hairline)' }}>
            <Label>read this before quoting the number above</Label>
            <p className="t-caption muted" style={{ marginTop: 12, marginBottom: 0, maxWidth: '80ch' }}>
              {cov.covered} of the {cov.inBook} entities on a matter in this demo have an ownership
              edge — {Math.round(cov.ratio * 100)}%. That figure is an artefact of the seed, not a
              finding: the book was sampled from groups that already had edges, so it could not
              come out any other way. The {(reg.ratio * 100).toFixed(1)}% above is the honest one,
              measured across the whole register, and the gap between them is this product's
              largest open question — the registry tier can only ever watch a few percent of a real
              firm's book.
            </p>
          </div>
        </div>
      </section>

      <section className="section band-pale-green">
        <div className="wrap stack-lg">
          <Label>every matter, re-checked against the current graph</Label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {(['hard', 'possible', 'clear'] as const).map((k) => (
              <button
                key={k}
                className="btn-outline"
                style={filter === k ? { background: 'var(--primary)', color: '#fff', borderColor: 'var(--primary)' } : undefined}
                onClick={() => setFilter(k)}
              >
                {k} · {t[k]}
              </button>
            ))}
          </div>
          <div className="rows">
            {shown.slice(0, 40).map((v) => (
              <button key={v.matter.id} className="rowitem" onClick={() => goto('intake', v.clientId)}>
                <div>
                  <div>{entityName(v.clientId)}</div>
                  <div className="t-caption muted">
                    {v.matter.name} · {v.matter.leadPartner}
                  </div>
                </div>
                <StatusChip status={v.verdict.status} />
                <span className="t-mono dim">
                  {v.verdict.chainScore !== undefined ? `score ${v.verdict.chainScore}` : '—'}
                </span>
              </button>
            ))}
          </div>
          {shown.length > 40 && (
            <p className="t-caption muted">Showing 40 of {shown.length}.</p>
          )}
        </div>
      </section>
    </>
  );
}
