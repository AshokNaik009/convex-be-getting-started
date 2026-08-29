/**
 * Book modules: Matters, Entities, Coverage, Settings.
 *
 * Matters and Entities are the two objects a conflicts CRM actually holds. The
 * matter is the firm's own record; the entity is the graph asset that outlives
 * it — the tenth check into a corporate group is free because the group is
 * already mapped, and that only pays off if the entity has a page of its own.
 */

import { useMemo, useState } from 'react';
import { Chip, FamilyTree, Label, StatusChip, VerdictPanel } from '../components';
import {
  book,
  checkEntity,
  coverage,
  entityName,
  entityOf,
  ownerOf,
  rolesOf,
  scanBook,
  searchEntities,
  tally,
  treeFor,
} from '../engine';
import { useApp } from '../state';
import { closeMatter, createMatter, newId, recordCheck, removeParty, reopenMatter } from '../store';
import type { Party } from '../../../core/src/index.js';

const nf = new Intl.NumberFormat('en-US');

// ---------------------------------------------------------------------------
// Matters
// ---------------------------------------------------------------------------

export function Matters() {
  const { firm, after, route, go, state } = useApp();
  const selected = route.module === 'matters' ? route.id : undefined;
  if (selected) return <MatterDetail matterId={selected} />;

  const [q, setQ] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const [creating, setCreating] = useState(false);

  const scan = useMemo(() => scanBook(after, firm), [after, firm]);
  const verdictFor = new Map(scan.map((v) => [v.matter.id, v.verdict]));

  const rows = (showClosed ? firm.allMatters : firm.matters).filter(
    (m) =>
      q.trim().length === 0 ||
      m.name.toLowerCase().includes(q.toLowerCase()) ||
      m.id.toLowerCase().includes(q.toLowerCase()) ||
      m.leadPartner.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div className="module">
      <div className="module-head">
        <Label>book</Label>
        <h1>Matters</h1>
        <p>
          Every open matter, re-checked against the graph as it stands now — not as it
          stood when the matter was opened.
        </p>
      </div>

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input className="input" style={{ maxWidth: 300 }} value={q}
          onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, ref or partner…" />
        <button className="btn-outline"
          style={showClosed ? { background: 'var(--primary)', color: '#fff', borderColor: 'var(--primary)' } : undefined}
          onClick={() => setShowClosed((v) => !v)}>
          {showClosed ? 'Including closed' : 'Open only'}
        </button>
        <div className="spacer" />
        <button className="btn" onClick={() => setCreating(true)}>Open a matter</button>
      </div>

      {creating && <NewMatter onDone={() => setCreating(false)} />}

      <table className="table">
        <thead>
          <tr><th>Matter</th><th>Client</th><th>Lead</th><th>Opened</th><th className="shrink">Verdict</th></tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const client = firm.parties.find((p) => p.matterId === m.id && p.role === 'client');
            const v = verdictFor.get(m.id);
            return (
              <tr key={m.id} className="clickable" onClick={() => go({ module: 'matters', id: m.id })}>
                <td>
                  {m.name}
                  {firm.isClosed(m.id) && <Chip>closed</Chip>}
                </td>
                <td className="muted">{client ? entityName(client.entityId) : '—'}</td>
                <td className="muted">{m.leadPartner}</td>
                <td className="muted">{m.openedAt.slice(0, 10)}</td>
                <td className="shrink">{v ? <StatusChip status={v.status} /> : <span className="dim">—</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <div className="empty">No matters match.</div>}
    </div>
  );
}

function NewMatter({ onDone }: { onDone: () => void }) {
  const { mutate, go } = useApp();
  const [name, setName] = useState('');
  const [ref, setRef] = useState('');
  const [partner, setPartner] = useState('');
  const [clientQ, setClientQ] = useState('');
  const [client, setClient] = useState<string | null>(null);

  const results = useMemo(() => searchEntities(clientQ, 5), [clientQ]);

  return (
    <div className="panel" style={{ marginBottom: 24 }}>
      <Label>open a matter</Label>
      <div className="grid-2" style={{ marginTop: 12 }}>
        <div className="field">
          <label>Matter name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Share purchase — Project Meridian" />
        </div>
        <div className="field">
          <label>Reference</label>
          <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="M-3001" />
        </div>
        <div className="field">
          <label>Lead partner</label>
          <input className="input" value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="A. Haddad" />
        </div>
        <div className="field">
          <label>Client</label>
          {client ? (
            <div className="row">
              <span>{entityName(client)}</span>
              <button className="btn-text" style={{ fontSize: 14 }} onClick={() => setClient(null)}>change</button>
            </div>
          ) : (
            <>
              <input className="input" value={clientQ} onChange={(e) => setClientQ(e.target.value)}
                placeholder="Search the graph…" />
              {results.length > 0 && (
                <div className="results" style={{ position: 'static', marginTop: 6 }}>
                  {results.map((r) => (
                    <button key={r.entity.id} onClick={() => { setClient(r.entity.id); setClientQ(''); }}>
                      {r.entity.legalName}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn" disabled={!name || !ref || !partner || !client}
          onClick={() => {
            mutate((s) => {
              const { state, matterId } = createMatter(s, {
                name, ref, leadPartner: partner,
                parties: [{ entityId: client!, role: 'client' as const }],
              });
              queueMicrotask(() => go({ module: 'matters', id: matterId }));
              return state;
            });
            onDone();
          }}>
          Open matter
        </button>
        <button className="btn-text" onClick={onDone}>Cancel</button>
      </div>
      <p className="t-caption muted" style={{ marginTop: 12, marginBottom: 0 }}>
        Opening a matter adds its parties to the conflicts surface immediately — every
        other matter is re-checked against them.
      </p>
    </div>
  );
}

function MatterDetail({ matterId }: { matterId: string }) {
  const { firm, after, go, mutate, state } = useApp();
  const matter = firm.matterById.get(matterId);
  if (!matter) {
    return (
      <div className="module">
        <button className="crumb" onClick={() => go({ module: 'matters' })}>← All matters</button>
        <div className="empty" style={{ marginTop: 24 }}>That matter no longer exists.</div>
      </div>
    );
  }

  const parties = firm.parties.filter((p) => p.matterId === matterId);
  const client = parties.find((p) => p.role === 'client');
  const scan = useMemo(() => scanBook(after, firm), [after, firm]);
  const verdict = scan.find((v) => v.matter.id === matterId)?.verdict;
  const closed = firm.isClosed(matterId);

  return (
    <div className="module">
      <button className="crumb" onClick={() => go({ module: 'matters' })}>← All matters</button>

      <div className="module-head" style={{ marginTop: 12 }}>
        <Label>{matter.ref} · opened {matter.openedAt.slice(0, 10)}{closed ? ' · closed' : ''}</Label>
        <h1>{matter.name}</h1>
        <p>Lead partner {matter.leadPartner}.</p>
      </div>

      <div className="detail">
        <div>
          <div className="panel">
            <Label>parties</Label>
            <table className="table" style={{ marginTop: 8 }}>
              <thead><tr><th>Entity</th><th>Role</th><th className="shrink">Ultimate owner</th><th /></tr></thead>
              <tbody>
                {parties.map((p, i) => (
                  <tr key={i}>
                    <td className="clickable" onClick={() => go({ module: 'entities', id: p.entityId })}>
                      {entityName(p.entityId)}
                    </td>
                    <td><Chip kind={p.role === 'adverse' ? 'possible' : undefined}>{p.role}</Chip></td>
                    <td className="shrink muted">{entityName(ownerOf(after, p.entityId).ultimateOwner)}</td>
                    <td className="shrink">
                      <button className="btn-text" style={{ fontSize: 13 }}
                        onClick={() => mutate((s) => removeParty(s, { matterId, entityId: p.entityId, role: p.role }))}>
                        remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {parties.length === 0 && <p className="t-caption muted">No parties on this matter.</p>}
            <AddParty matterId={matterId} />
          </div>

          {verdict && (
            <div className="panel">
              <VerdictPanel verdict={verdict} name={client ? entityName(client.entityId) : matter.name} />
            </div>
          )}
        </div>

        <aside>
          <div className="panel">
            <Label>matter</Label>
            <dl className="kv" style={{ marginTop: 12 }}>
              <dt>ref</dt><dd>{matter.ref}</dd>
              <dt>lead</dt><dd>{matter.leadPartner}</dd>
              <dt>opened</dt><dd>{matter.openedAt.slice(0, 10)}</dd>
              <dt>status</dt><dd>{closed ? <Chip>closed</Chip> : <Chip kind="clear">open</Chip>}</dd>
            </dl>
            <button className="btn-outline" style={{ width: '100%', marginTop: 16 }}
              onClick={() => mutate((s) => (closed ? reopenMatter(s, matterId) : closeMatter(s, matterId)))}>
              {closed ? 'Reopen matter' : 'Close matter'}
            </button>
            <p className="t-caption muted" style={{ marginTop: 10, marginBottom: 0 }}>
              Closing removes its parties from the conflicts surface immediately. Story 17
              wants a configurable tail here; until that exists, closing is visible rather
              than silently retaining them.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function AddParty({ matterId }: { matterId: string }) {
  const { mutate } = useApp();
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Party['role']>('adverse');
  const results = useMemo(() => searchEntities(q, 5), [q]);

  return (
    <div style={{ marginTop: 16 }}>
      <div className="row">
        <select className="input" style={{ maxWidth: 140 }} value={role}
          onChange={(e) => setRole(e.target.value as Party['role'])}>
          <option value="adverse">Adverse</option>
          <option value="client">Client</option>
          <option value="related">Related</option>
        </select>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Add a party — search the graph…" />
      </div>
      {results.length > 0 && (
        <div className="results" style={{ position: 'static', marginTop: 6 }}>
          {results.map((r) => (
            <button key={r.entity.id} onClick={() => {
              mutate((s) => ({ ...s, parties: [...s.parties, { matterId, entityId: r.entity.id, role }] }));
              setQ('');
            }}>
              {r.entity.legalName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

export function Entities() {
  const { route, go } = useApp();
  const selected = route.module === 'entities' ? route.id : undefined;
  if (selected) return <EntityDetail entityId={selected} />;

  const [q, setQ] = useState('');
  const results = useMemo(() => searchEntities(q, 25), [q]);

  return (
    <div className="module">
      <div className="module-head">
        <Label>graph</Label>
        <h1>Entities</h1>
        <p>
          {nf.format(book.entities.length)} companies across {book.meta.groups} real corporate
          groups. Every family tree established here is permanent, reusable inventory.
        </p>
      </div>

      <input className="input" style={{ maxWidth: 460 }} value={q}
        onChange={(e) => setQ(e.target.value)} placeholder="Search by legal name…" autoFocus />

      {q.trim().length < 2 ? (
        <div className="empty" style={{ marginTop: 24 }}>
          Type at least two characters. Matching uses the same resolver the conflicts check does,
          so transliterations and suffix variants score too.
        </div>
      ) : (
        <table className="table" style={{ marginTop: 24 }}>
          <thead><tr><th>Company</th><th className="shrink">Jurisdiction</th><th className="num">Match</th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.entity.id} className="clickable" onClick={() => go({ module: 'entities', id: r.entity.id })}>
                <td>{r.entity.legalName}</td>
                <td className="shrink muted">{r.entity.jurisdiction ?? r.entity.country}</td>
                <td className="num">{r.score.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {q.trim().length >= 2 && results.length === 0 && (
        <div className="empty" style={{ marginTop: 24 }}>Nothing in the graph resembles that name.</div>
      )}
    </div>
  );
}

function EntityDetail({ entityId }: { entityId: string }) {
  const { firm, after, go, mutate, user, state } = useApp();
  const entity = entityOf(entityId);
  const verdict = useMemo(() => checkEntity(entityId, after, firm), [entityId, after, firm]);
  const tree = useMemo(() => treeFor(after, entityId), [after, entityId]);
  const roles = rolesOf(firm, entityId);
  const adverseIds = useMemo(
    () => new Set(firm.parties.filter((p) => p.role === 'adverse').map((p) => p.entityId)),
    [firm],
  );
  const existing = state.checks.find((c) => c.entityId === entityId && !c.decision);

  if (!entity) {
    return <div className="module"><div className="empty">Unknown entity.</div></div>;
  }

  return (
    <div className="module">
      <button className="crumb" onClick={() => go({ module: 'entities' })}>← All entities</button>

      <div className="module-head" style={{ marginTop: 12 }}>
        <Label>{entity.jurisdiction ?? entity.country} · LEI {entity.lei}</Label>
        <h1>{entity.legalName}</h1>
      </div>

      <div className="detail">
        <div>
          <div className="panel">
            <VerdictPanel verdict={verdict} name={entity.legalName} />
          </div>

          <div className="panel">
            <Label>family tree</Label>
            <div className="tree" style={{ marginTop: 12 }}>
              <FamilyTree node={tree} focusId={entityId} adverseIds={adverseIds} />
            </div>
          </div>
        </div>

        <aside>
          <div className="panel">
            <Label>run a check</Label>
            <p className="t-caption muted" style={{ marginTop: 8 }}>
              Records this verdict against your name so the decision can be made and
              audited separately.
            </p>
            {existing ? (
              <button className="btn" style={{ width: '100%' }}
                onClick={() => go({ module: 'checks', id: existing.id })}>
                Open the pending check
              </button>
            ) : (
              <button className="btn" style={{ width: '100%' }}
                onClick={() => {
                  const id = newId('chk');
                  mutate((s) => recordCheck(s, {
                    id,
                    entityId,
                    entityName: entity.legalName,
                    verdictStatus: verdict.status,
                    chainScore: verdict.chainScore,
                    matterIds: verdict.matterIds,
                    reasoning: verdict.reasoning,
                    thin: verdict.thin,
                    thresholdVersion: verdict.thresholdVersion,
                    runAt: new Date().toISOString(),
                    runBy: user?.id ?? 'unknown',
                  }));
                  go({ module: 'checks', id });
                }}>
                Record this check
              </button>
            )}
          </div>

          <div className="panel">
            <Label>roles in the book</Label>
            {roles.length === 0 ? (
              <p className="t-caption muted" style={{ marginTop: 8, marginBottom: 0 }}>
                Not a party on any open matter.
              </p>
            ) : (
              <table className="table" style={{ marginTop: 8 }}>
                <tbody>
                  {roles.map((r, i) => (
                    <tr key={i} className="clickable" onClick={() => go({ module: 'matters', id: r.matterId })}>
                      <td>{r.matter?.name ?? r.matterId}</td>
                      <td className="shrink"><Chip kind={r.role === 'adverse' ? 'possible' : undefined}>{r.role}</Chip></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel">
            <Label>ultimate owner</Label>
            <div style={{ marginTop: 8 }}>{entityName(ownerOf(after, entityId).ultimateOwner)}</div>
          </div>
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coverage
// ---------------------------------------------------------------------------

export function Coverage() {
  const { firm, after } = useApp();
  const cov = useMemo(() => coverage(after, firm), [after, firm]);
  const reg = cov.register;

  return (
    <div className="module">
      <div className="module-head">
        <Label>firm</Label>
        <h1>Coverage</h1>
        <p>What the register can see, and what it cannot.</p>
      </div>

      <div className="strip">
        <div>
          <div className="v">{(reg.ratio * 100).toFixed(1)}%</div>
          <div className="k t-label">register-wide coverage</div>
        </div>
        <div>
          <div className="v">{nf.format(reg.withAnyParent)}</div>
          <div className="k t-label">LEIs with a parent</div>
        </div>
        <div>
          <div className="v">{cov.ultimateOnly}</div>
          <div className="k t-label">ultimate-parent claims</div>
        </div>
        <div>
          <div className="v">{cov.stale}</div>
          <div className="k t-label">lapsed, none retracted</div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 24 }}>
        <Label>read this before quoting the number above</Label>
        <p className="t-caption muted" style={{ marginTop: 12, marginBottom: 0, maxWidth: '80ch' }}>
          {cov.covered} of the {cov.inBook} entities on a matter in this demo have an ownership
          edge — {Math.round(cov.ratio * 100)}%. That figure is an artefact of the seed, not a
          finding: the book was sampled from groups that already had edges, so it could not come
          out any other way. The {(reg.ratio * 100).toFixed(1)}% above is the honest one, measured
          across all {nf.format(reg.leiRecords)} LEI records, and the gap between them is this
          product's largest open question — the registry tier can only ever watch a few percent
          of a real firm's book.
        </p>
      </div>

      <div className="panel">
        <Label>lapsed edges decay, they are never retracted</Label>
        <p className="t-caption muted" style={{ marginTop: 12, marginBottom: 0, maxWidth: '80ch' }}>
          A LAPSED registration means the filer stopped re-certifying. It does not mean ownership
          ended. Reading it as "parent removed" would retract the edge, and retracting a parent
          edge is the one move that turns a hard verdict into a clear one — the system silently
          clearing a real conflict. {cov.stale} edges in this book are lapsed. All of them remain
          in traversal at a reduced score.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const INTEGRATIONS = [
  {
    name: 'Devin',
    role: 'Explains the corporate action behind a detected change (D7).',
    detail:
      'The register proves that ownership moved. No register will ever say what happened — no acquisition, no announcement, no consideration. Devin is briefed with the registry finding and returns a cited corporate action.',
  },
  {
    name: 'Convex',
    role: 'Backend of record for entities, matters, checks and alerts.',
    detail:
      'State currently persists to this browser via localStorage. Every write already goes through a single store module with one mutation per logical write, so moving to Convex replaces that file and nothing else.',
  },
  {
    name: 'Context.dev',
    role: 'Watches the part of the book no register describes.',
    detail:
      'Register coverage is 4.1%. The perception tier is what would carry the other 96%, and it is entirely undesigned — the largest open question in the product.',
  },
];

export function Settings() {
  const { state, resetAll } = useApp();
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="module">
      <div className="module-head">
        <Label>firm</Label>
        <h1>Settings</h1>
      </div>

      <div className="panel">
        <Label>firm</Label>
        <dl className="kv" style={{ marginTop: 12 }}>
          <dt>name</dt><dd>{state.firm?.name}</dd>
          <dt>created</dt><dd>{state.firm?.createdAt.slice(0, 10)}</dd>
          <dt>users</dt><dd>{state.users.map((u) => `${u.name} (${u.role})`).join(', ')}</dd>
        </dl>
      </div>

      <h2 className="t-feature" style={{ marginTop: 32, marginBottom: 4 }}>Integrations</h2>
      <p className="t-caption muted" style={{ marginTop: 0 }}>
        None of these is connected. They are listed with what they would do rather than
        shown as working, because a placeholder that looks live is worse than an empty slot.
      </p>

      {INTEGRATIONS.map((i) => (
        <div className="panel" key={i.name}>
          <div className="row-between">
            <div>
              <div className="t-feature">{i.name}</div>
              <div className="t-caption muted" style={{ marginTop: 4 }}>{i.role}</div>
            </div>
            <Chip>not connected</Chip>
          </div>
          <p className="t-caption muted" style={{ marginTop: 12, marginBottom: 0, maxWidth: '78ch' }}>
            {i.detail}
          </p>
        </div>
      ))}

      <h2 className="t-feature" style={{ marginTop: 32, marginBottom: 4 }}>Demo</h2>
      <div className="panel">
        <Label>reset</Label>
        <p className="t-caption muted" style={{ marginTop: 8 }}>
          Clears the firm, every recorded check, alert state, dispute and matter created in
          this browser. The seeded book is untouched.
        </p>
        {confirming ? (
          <div className="row">
            <button className="btn" onClick={resetAll}>Yes, wipe everything</button>
            <button className="btn-text" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        ) : (
          <button className="btn-outline" onClick={() => setConfirming(true)}>Reset this demo</button>
        )}
      </div>
    </div>
  );
}
