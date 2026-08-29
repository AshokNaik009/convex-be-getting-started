import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  RUBRIC_TABLE,
  THRESHOLD_VERSION,
  entityName,
  entityOf,
  rolesOf,
} from './engine';
import type { Relationship, TreeNode, Verdict } from './engine';
import type { EntityId, GraphSlice } from '../../core/src/index.js';

// ---------------------------------------------------------------------------

export function Chip({ kind, children }: { kind?: string; children: ReactNode }) {
  return <span className={`chip ${kind ? `chip-${kind}` : ''}`}>{children}</span>;
}

export function StatusChip({ status }: { status: Verdict['status'] }) {
  return <Chip kind={status}>{status}</Chip>;
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="t-label">{children}</div>;
}

/** A measured number with its unit. Never a number without what produced it. */
export function Stat({ value, label, sub }: { value: ReactNode; label: string; sub?: string }) {
  return (
    <div>
      <div className="t-product" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div className="t-label" style={{ marginTop: 12 }}>{label}</div>
      {sub && <div className="t-caption muted" style={{ marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Family tree
//
// Rendered from the core's own `familyTree`, which marks a node `repeated` when
// it has already appeared above rather than expanding it twice. Diamonds arise
// here from an entity carrying both a published parent and a register's claim
// about the top of its group; drawing both without the repeat marker would show
// the same subsidiary twice and imply two companies where there is one.
// ---------------------------------------------------------------------------

export function FamilyTree({
  node,
  focusId,
  adverseIds,
  root = true,
}: {
  node: TreeNode;
  focusId?: EntityId;
  adverseIds?: Set<EntityId>;
  root?: boolean;
}) {
  const isFocus = node.entityId === focusId;
  const isAdverse = adverseIds?.has(node.entityId) ?? false;
  const e = entityOf(node.entityId);

  const body = (
    <li>
      <div className="tree-node">
        <span
          className={`tree-name ${isFocus ? 'tree-self' : ''} ${isAdverse ? 'tree-adverse' : ''}`}
        >
          {node.legalName}
        </span>
        {e?.country && <span className="tree-cc">{e.country}</span>}
        {node.edge?.kind === 'ultimate-parent' && <Chip kind="registry">ultimate claim</Chip>}
        {node.edge?.stale && <Chip kind="stale">lapsed</Chip>}
        {node.repeated && <span className="tree-repeat">— shown above</span>}
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child, i) => (
            <FamilyTree
              key={`${child.entityId}-${i}`}
              node={child}
              focusId={focusId}
              adverseIds={adverseIds}
              root={false}
            />
          ))}
        </ul>
      )}
    </li>
  );

  return root ? <ul>{body}</ul> : body;
}

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------

/**
 * The chain, link by link, with the arithmetic shown.
 *
 * PRD.md:298 forbids a verdict resting on a score the firm cannot inspect, so the
 * rubric is rendered beside the chain rather than referenced. A partner re-derives
 * the number on paper from what is on screen.
 */
export function ChainTable({ verdict }: { verdict: Verdict }) {
  if (verdict.chain.length === 0) {
    return (
      <p className="t-caption muted">
        No ownership chain — the match rests on the firm's own record of the parties.
      </p>
    );
  }
  return (
    <div className="rows">
      {verdict.chain.map((link, i) => (
        <div className="rowitem" key={`${link.relationshipId}-${i}`} style={{ cursor: 'default' }}>
          <div>
            <div>{entityName(link.fromEntityId)}</div>
            <div className="t-caption muted">↳ {entityName(link.toEntityId)}</div>
          </div>
          <div className="row">
            <Chip kind="registry">{link.sourceAuthority}</Chip>
            <Chip kind="registry">{link.confidence}</Chip>
            {link.stale && <Chip kind="stale">lapsed −1</Chip>}
          </div>
          <div className="t-mono" style={{ minWidth: 64, textAlign: 'right' }}>
            score {link.score}
          </div>
        </div>
      ))}
      <div className="row-between" style={{ padding: '16px 0' }}>
        <span className="t-label">chain = min(link)</span>
        <span className="t-mono">{verdict.chainScore ?? '—'}</span>
      </div>
    </div>
  );
}

export function VerdictPanel({ verdict, name }: { verdict: Verdict; name: string }) {
  const [showRubric, setShowRubric] = useState(false);
  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <Label>verdict</Label>
          <h3 className="t-card" style={{ marginTop: 8 }}>{name}</h3>
        </div>
        <StatusChip status={verdict.status} />
      </div>

      {verdict.thin && (
        <div className="card" style={{ borderColor: 'var(--coral-soft)' }}>
          <Label>thin evidence</Label>
          <p className="t-caption" style={{ marginTop: 8, marginBottom: 0 }}>
            The weakest link rests on inference or low confidence. Not sufficient to block an
            engagement unaided.
          </p>
        </div>
      )}

      {verdict.reasoning ? (
        <p className="t-lead" style={{ margin: 0 }}>{verdict.reasoning}</p>
      ) : (
        <p className="t-lead muted" style={{ margin: 0 }}>
          No adverse party in the firm's book is this entity, owns it, is owned by it, or shares
          its ultimate parent.
        </p>
      )}

      {verdict.matterIds.length > 0 && (
        <div>
          <Label>matters</Label>
          <div className="row" style={{ flexWrap: 'wrap', marginTop: 8 }}>
            {verdict.matterIds.map((id) => <Chip key={id}>{id}</Chip>)}
          </div>
        </div>
      )}

      <ChainTable verdict={verdict} />

      <div className="row-between">
        <span className="t-caption dim">rubric {THRESHOLD_VERSION}</span>
        <button className="btn-text" onClick={() => setShowRubric((v) => !v)}>
          {showRubric ? 'Hide the rubric' : 'Show the rubric'}
        </button>
      </div>
      {showRubric && <pre className="raw-row">{RUBRIC_TABLE.trim()}</pre>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Evidence (D11) — a registry citation, not a screenshot
// ---------------------------------------------------------------------------

export function EvidenceCard({ rel }: { rel: Relationship }) {
  const [open, setOpen] = useState(false);
  const ev = rel.evidence;
  if (!ev || ev.kind !== 'registry') {
    return <p className="t-caption muted">No citation attached to this edge.</p>;
  }
  return (
    <div className="stack-sm">
      <div className="row-between">
        <Label>registry citation</Label>
        <button className="btn-text" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide the record' : 'Show the record'}
        </button>
      </div>
      <div className="evidence">
        <div>file &nbsp;&nbsp;{ev.fileUrl}</div>
        <div>published &nbsp;{ev.publishDate}</div>
        <div>sha256 &nbsp;{ev.recordHash}</div>
      </div>
      {open && <pre className="raw-row">{ev.rawRow}</pre>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Triage (D14) — suppress and dispute are different acts, so they are two
// controls with different consequences printed on them. Never one menu.
// ---------------------------------------------------------------------------

export function TriageControls({
  onSuppress,
  onDispute,
  suppressed,
  edges,
  disputedIds,
}: {
  onSuppress: () => void;
  onDispute: (relId: string, reason: string) => void;
  suppressed: boolean;
  edges: Relationship[];
  disputedIds: Set<string>;
}) {
  const [mode, setMode] = useState<'none' | 'dispute'>('none');
  const [relId, setRelId] = useState(edges[0]?.id ?? '');
  const [reason, setReason] = useState('');

  return (
    <div className="stack">
      <div className="grid-2">
        <div className="card-on-dark stack-sm">
          <Label>suppress</Label>
          <p className="t-caption" style={{ margin: 0, opacity: 0.85 }}>
            Hides this one alert on one matter. The graph is untouched, every other matter keeps
            its verdict, and a further change re-raises it.
          </p>
          <button className="btn btn-on-dark" onClick={onSuppress} disabled={suppressed}>
            {suppressed ? 'Suppressed for this matter' : 'Suppress for this matter'}
          </button>
        </div>

        <div className="card-on-dark stack-sm">
          <Label>dispute</Label>
          <p className="t-caption" style={{ margin: 0, opacity: 0.85 }}>
            Asserts an ownership edge is wrong. It leaves traversal everywhere, so
            <strong> every matter in the book is re-checked</strong>. Requires a written reason and
            is audit-logged.
          </p>
          <button
            className="btn btn-outline-dark"
            onClick={() => setMode((m) => (m === 'dispute' ? 'none' : 'dispute'))}
            disabled={edges.length === 0}
          >
            {mode === 'dispute' ? 'Cancel' : 'Dispute an ownership edge'}
          </button>
        </div>
      </div>

      {mode === 'dispute' && (
        <div className="card-on-dark stack-sm">
          <Label>which edge is wrong?</Label>
          <select className="input" value={relId} onChange={(e) => setRelId(e.target.value)}>
            {edges.map((r) => (
              <option key={r.id} value={r.id}>
                {entityName(r.fromEntityId)} → {entityName(r.toEntityId)} ({r.kind})
                {disputedIds.has(r.id) ? ' — already disputed' : ''}
              </option>
            ))}
          </select>
          <textarea
            className="input"
            placeholder="Why is this edge wrong? Recorded against the analyst and shown on every re-check."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            className="btn btn-on-dark"
            disabled={reason.trim().length < 8 || !relId}
            onClick={() => {
              onDispute(relId, reason.trim());
              setReason('');
              setMode('none');
            }}
          >
            Dispute this edge and re-check the book
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export function RoleList({ entityId }: { entityId: EntityId }) {
  const roles = rolesOf(entityId);
  if (roles.length === 0) return <p className="t-caption muted">Not a party on any open matter.</p>;
  return (
    <div className="rows">
      {roles.map((r, i) => (
        <div className="rowitem" key={i} style={{ cursor: 'default' }}>
          <div>
            <div>{r.matter.name}</div>
            <div className="t-caption muted">{r.matter.leadPartner} · opened {r.matter.openedAt}</div>
          </div>
          <Chip kind={r.role === 'adverse' ? 'possible' : undefined}>{r.role}</Chip>
          <span className="t-mono dim">{r.matterId}</span>
        </div>
      ))}
    </div>
  );
}

export function OwnerLine({ slice, id }: { slice: GraphSlice; id: EntityId }) {
  return <span className="t-mono">{entityName(id)}</span>;
}
