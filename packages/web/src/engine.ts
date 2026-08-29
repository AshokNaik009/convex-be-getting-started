/**
 * The engine — the only place the UI touches the core.
 *
 * Everything below is a thin wrapper: it loads a slice out of the book, calls a
 * pure function from @adverse/core, and hands back the result. No verdict, score,
 * chain or materiality decision is made in this file, because every one of those
 * is already decided in code that runs against fixture tables in milliseconds.
 */

import {
  check,
  diff,
  exposureWindowDays,
  familyTree,
  groupIntoActions,
  sliceAt,
  ultimateOwner,
  score as nameScore,
  RUBRIC_TABLE,
  THRESHOLD_VERSION,
} from '../../core/src/index.js';
import type {
  CorporateActionGroup,
  Entity,
  EntityId,
  GraphSlice,
  Matter,
  Party,
  Relationship,
  TreeNode,
  Verdict,
} from '../../core/src/index.js';
import raw from './data/book.json';

export interface Book {
  entities: Entity[];
  baseline: Relationship[];
  delta: Relationship[];
  matters: Matter[];
  parties: Party[];
  meta: {
    generatedAt: string;
    source: { fileUrl: string; publishDate: string };
    cutoff: string;
    detectedAt: string;
    groups: number;
    registryRows: number;
    staleEdges: number;
    ultimateOnly: number;
    /** Measured across the whole register, never over the seeded book. */
    register: {
      relationshipRecords: number;
      leiRecords: number;
      withAnyParent: number;
      ratio: number;
    };
    fiction: string;
  };
}

export const book = raw as unknown as Book;
export { RUBRIC_TABLE, THRESHOLD_VERSION, exposureWindowDays, nameScore };
export type { CorporateActionGroup, Entity, Relationship, TreeNode, Verdict };

const BEFORE_AT = '2026-06-30';
export const DETECTED_AT = book.meta.detectedAt;

const entityById = new Map(book.entities.map((e) => [e.id, e]));
export const entityName = (id?: EntityId) =>
  (id && entityById.get(id)?.legalName) ?? id ?? '—';
export const entityOf = (id: EntityId) => entityById.get(id);
export const matterById = new Map(book.matters.map((m) => [m.id, m]));

/**
 * Analyst state (D14). Suppress and dispute are deliberately separate stores,
 * because they act on different things and have different blast radii.
 */
export interface AnalystState {
  /** `${actionKey}::${matterId}` — one alert, one matter. The graph is untouched. */
  suppressed: Set<string>;
  /** relationshipId -> written reason. The edge leaves traversal everywhere. */
  disputed: Map<string, string>;
}

export const emptyState = (): AnalystState => ({ suppressed: new Set(), disputed: new Map() });

/** Apply disputes to the edge set. A disputed edge is excluded from traversal. */
function withDisputes(rels: Relationship[], state: AnalystState): Relationship[] {
  if (state.disputed.size === 0) return rels;
  return rels.map((r) => (state.disputed.has(r.id) ? { ...r, disputed: true } : r));
}

export function slices(state: AnalystState) {
  const before = sliceAt({
    at: BEFORE_AT,
    lens: 'known',
    entities: book.entities,
    relationships: withDisputes(book.baseline, state),
  });
  const after = sliceAt({
    at: DETECTED_AT,
    lens: 'known',
    entities: book.entities,
    relationships: withDisputes([...book.baseline, ...book.delta], state),
  });
  return { before, after };
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

export interface MatterVerdict {
  matter: Matter;
  clientId: EntityId;
  verdict: Verdict;
}

/**
 * Memoised per slice. A slice is immutable and a full scan is the most expensive
 * read in the app, while three separate panels on the overview each want the same
 * one; without this they each pay for it.
 */
const SCAN_CACHE = new WeakMap<GraphSlice, MatterVerdict[]>();

/** Every matter's client, checked against every adverse party on every OTHER matter. */
export function scanBook(slice: GraphSlice): MatterVerdict[] {
  const cached = SCAN_CACHE.get(slice);
  if (cached) return cached;

  const out: MatterVerdict[] = [];
  for (const matter of book.matters) {
    const client = book.parties.find((p) => p.matterId === matter.id && p.role === 'client');
    if (!client) continue;
    out.push({
      matter,
      clientId: client.entityId,
      verdict: check({
        entityId: client.entityId,
        entityName: entityName(client.entityId),
        candidates: book.parties.filter((p) => p.matterId !== matter.id),
        slice,
      }),
    });
  }
  SCAN_CACHE.set(slice, out);
  return out;
}

/** An intake check: one prospective client against the whole book. */
export function checkEntity(entityId: EntityId, slice: GraphSlice): Verdict {
  return check({
    entityId,
    entityName: entityName(entityId),
    candidates: book.parties,
    slice,
  });
}

export const tally = (vs: MatterVerdict[]) => ({
  hard: vs.filter((v) => v.verdict.status === 'hard').length,
  possible: vs.filter((v) => v.verdict.status === 'possible').length,
  clear: vs.filter((v) => v.verdict.status === 'clear').length,
});

/**
 * Conflicts that did not exist when the matter was opened.
 *
 * This is the product's central claim, so it is computed rather than asserted:
 * the same check, run on both sides of the delta, keeping only the matters whose
 * status worsened. If it returns nothing, it must show nothing.
 */
export interface NewConflict {
  matter: Matter;
  clientId: EntityId;
  from: Verdict['status'];
  to: Verdict['status'];
  verdict: Verdict;
}

export function newConflicts(before: GraphSlice, after: GraphSlice): NewConflict[] {
  const rank = { clear: 0, possible: 1, hard: 2 } as const;
  const out: NewConflict[] = [];
  const beforeScan = new Map(scanBook(before).map((v) => [v.matter.id, v]));
  for (const now of scanBook(after)) {
    const was = beforeScan.get(now.matter.id);
    if (!was) continue;
    if (rank[now.verdict.status] > rank[was.verdict.status]) {
      out.push({
        matter: now.matter,
        clientId: now.clientId,
        from: was.verdict.status,
        to: now.verdict.status,
        verdict: now.verdict,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Alerts — keyed to the corporate action, never to the entity (D6)
// ---------------------------------------------------------------------------

export interface Alert extends CorporateActionGroup {
  key: string;
  exposureDays: number | undefined;
  /** Matters touched because one of their parties changed hands. */
  affectedMatterIds: string[];
  /** The registry edges that evidence this action. */
  edges: Relationship[];
}

export const actionKey = (a: CorporateActionGroup) =>
  `${a.newUltimateOwner ?? 'none'}::${a.occurredAt ?? 'undated'}`;

export function alertsFor(before: GraphSlice, after: GraphSlice, state: AnalystState): Alert[] {
  const changes = diff(before, after, { detectedAt: DETECTED_AT });
  const disputedOut = (r: Relationship) => !state.disputed.has(r.id);

  return groupIntoActions(changes)
    .map((action) => {
      const affected = new Set(action.entityIds);
      const matterIds = [
        ...new Set(
          book.parties.filter((p) => affected.has(p.entityId)).map((p) => p.matterId),
        ),
      ];
      return {
        ...action,
        key: actionKey(action),
        exposureDays: action.changes[0] ? exposureWindowDays(action.changes[0]) : undefined,
        affectedMatterIds: matterIds,
        edges: book.delta.filter((r) => affected.has(r.fromEntityId)).filter(disputedOut),
      };
    })
    .sort((a, b) => b.entityIds.length - a.entityIds.length);
}

// ---------------------------------------------------------------------------
// Graph reads
// ---------------------------------------------------------------------------

export const treeFor = (slice: GraphSlice, id: EntityId): TreeNode => familyTree(slice, id);
export const ownerOf = (slice: GraphSlice, id: EntityId) => ultimateOwner(slice, id);

/** Roles this entity holds across the firm's book. */
export function rolesOf(entityId: EntityId) {
  return book.parties
    .filter((p) => p.entityId === entityId)
    .map((p) => ({ ...p, matter: matterById.get(p.matterId)! }));
}

/**
 * Registry coverage across the book (story 122, D5).
 *
 * Reported as a measured query, never as a chosen metric. `dark` is the share of
 * the book with no ownership edge at all — the part no register is watching.
 */
export function coverage(slice: GraphSlice) {
  const withEdge = new Set<EntityId>();
  for (const r of slice.relationships) {
    withEdge.add(r.fromEntityId);
    withEdge.add(r.toEntityId);
  }
  const inBook = new Set(book.parties.map((p) => p.entityId));
  const covered = [...inBook].filter((id) => withEdge.has(id));
  return {
    total: book.entities.length,
    edges: slice.relationships.length,
    stale: slice.relationships.filter((r) => r.stale).length,
    ultimateOnly: slice.relationships.filter((r) => r.kind === 'ultimate-parent').length,
    inBook: inBook.size,
    covered: covered.length,
    dark: inBook.size - covered.length,
    ratio: inBook.size === 0 ? 0 : covered.length / inBook.size,
  };
}

/** Name search over the book, using the core's own resolver score. */
export function searchEntities(query: string, limit = 8) {
  const q = query.trim();
  if (q.length < 2) return [];
  return book.entities
    .map((e) => ({ entity: e, score: nameScore(q, e.legalName) }))
    .filter((r) => r.score >= 0.55)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
