/**
 * The engine — the only place the UI touches the core, and the only place the
 * immutable book is composed with the firm's own recorded work.
 *
 * Everything here is a thin wrapper: it loads a slice, calls a pure function
 * from @adverse/core, and hands back the result. No verdict, score, chain or
 * materiality decision is made in this file, because every one of those is
 * already decided in code that runs against fixture tables in milliseconds.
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
  AlertRecord,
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
import type { AdverseState } from './store';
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
export const allEntities = book.entities;

// ---------------------------------------------------------------------------
// The firm — the seeded book layered with what the firm has done since.
// ---------------------------------------------------------------------------

export interface Firm {
  /** Open matters only. Conflicts are checked against these. */
  matters: Matter[];
  /** Every matter, including closed ones, for history and matter pages. */
  allMatters: Matter[];
  parties: Party[];
  matterById: Map<string, Matter>;
  isClosed: (id: string) => boolean;
}

export function firmOf(state: AdverseState): Firm {
  const closed = new Set(state.closedMatterIds);
  const allMatters = [...state.matters, ...book.matters];
  const parties = [...state.parties, ...book.parties];
  return {
    allMatters,
    matters: allMatters.filter((m) => !closed.has(m.id)),
    // A closed matter's parties leave the conflicts surface with it. Story 17
    // wants a configurable tail here; until that exists, closing is immediate
    // and visible rather than silently retaining the parties.
    parties: parties.filter((p) => !closed.has(p.matterId)),
    matterById: new Map(allMatters.map((m) => [m.id, m])),
    isClosed: (id) => closed.has(id),
  };
}

// ---------------------------------------------------------------------------
// Slices
// ---------------------------------------------------------------------------

/** Apply disputes to the edge set. A disputed edge is excluded from traversal. */
function withDisputes(rels: Relationship[], disputed: Set<string>): Relationship[] {
  if (disputed.size === 0) return rels;
  return rels.map((r) => (disputed.has(r.id) ? { ...r, disputed: true } : r));
}

export function slices(state: AdverseState) {
  const disputed = new Set(state.disputes.map((d) => d.relationshipId));
  const before = sliceAt({
    at: BEFORE_AT,
    lens: 'known',
    entities: book.entities,
    relationships: withDisputes(book.baseline, disputed),
  });
  const after = sliceAt({
    at: DETECTED_AT,
    lens: 'known',
    entities: book.entities,
    relationships: withDisputes([...book.baseline, ...book.delta], disputed),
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
 * Memoised per (slice, firm). A slice is immutable and a full scan is the most
 * expensive read in the app, while several panels each want the same one.
 */
const SCAN_CACHE = new WeakMap<GraphSlice, Map<Firm, MatterVerdict[]>>();

/** Every open matter's client, checked against every adverse party on every OTHER matter. */
export function scanBook(slice: GraphSlice, firm: Firm): MatterVerdict[] {
  let perFirm = SCAN_CACHE.get(slice);
  if (!perFirm) {
    perFirm = new Map();
    SCAN_CACHE.set(slice, perFirm);
  }
  const cached = perFirm.get(firm);
  if (cached) return cached;

  const out: MatterVerdict[] = [];
  for (const matter of firm.matters) {
    const client = firm.parties.find((p) => p.matterId === matter.id && p.role === 'client');
    if (!client) continue;
    out.push({
      matter,
      clientId: client.entityId,
      verdict: check({
        entityId: client.entityId,
        entityName: entityName(client.entityId),
        candidates: firm.parties.filter((p) => p.matterId !== matter.id),
        slice,
      }),
    });
  }
  perFirm.set(firm, out);
  return out;
}

/** An intake check: one prospective client against the whole book. */
export function checkEntity(entityId: EntityId, slice: GraphSlice, firm: Firm): Verdict {
  return check({
    entityId,
    entityName: entityName(entityId),
    candidates: firm.parties,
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
 * The product's central claim, so it is computed rather than asserted: the same
 * check run on both sides of the delta, keeping only matters whose status
 * worsened. If it returns nothing, the UI must show nothing.
 */
export interface NewConflict {
  matter: Matter;
  clientId: EntityId;
  from: Verdict['status'];
  to: Verdict['status'];
  verdict: Verdict;
}

export function newConflicts(before: GraphSlice, after: GraphSlice, firm: Firm): NewConflict[] {
  const rank = { clear: 0, possible: 1, hard: 2 } as const;
  const out: NewConflict[] = [];
  const beforeScan = new Map(scanBook(before, firm).map((v) => [v.matter.id, v]));
  for (const now of scanBook(after, firm)) {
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

export interface DerivedAction extends CorporateActionGroup {
  key: string;
  exposureDays: number | undefined;
  affectedMatterIds: string[];
  /** The registry edges that evidence this action. */
  edges: Relationship[];
}

export const actionKey = (a: CorporateActionGroup) =>
  `${a.newUltimateOwner ?? 'none'}::${a.occurredAt ?? 'undated'}`;

export function derivedActions(
  before: GraphSlice,
  after: GraphSlice,
  firm: Firm,
  state: AdverseState,
): DerivedAction[] {
  const changes = diff(before, after, { detectedAt: DETECTED_AT });
  const disputed = new Set(state.disputes.map((d) => d.relationshipId));

  return groupIntoActions(changes)
    .map((action) => {
      const affected = new Set(action.entityIds);
      const matterIds = [
        ...new Set(firm.parties.filter((p) => affected.has(p.entityId)).map((p) => p.matterId)),
      ];
      return {
        ...action,
        key: actionKey(action),
        exposureDays: action.changes[0] ? exposureWindowDays(action.changes[0]) : undefined,
        affectedMatterIds: matterIds,
        edges: book.delta
          .filter((r) => affected.has(r.fromEntityId))
          .filter((r) => !disputed.has(r.id)),
      };
    })
    .sort((a, b) => b.affectedMatterIds.length - a.affectedMatterIds.length || b.entityIds.length - a.entityIds.length);
}

/** Shape a derived action as a storable alert row, for reconciliation. */
export const toAlertRecord = (a: DerivedAction): AlertRecord => ({
  id: a.key,
  status: 'open',
  newUltimateOwnerId: a.newUltimateOwner,
  occurredAt: a.occurredAt,
  detectedAt: DETECTED_AT,
  entityIds: a.entityIds,
  affectedMatterIds: a.affectedMatterIds,
});

// ---------------------------------------------------------------------------
// Graph reads
// ---------------------------------------------------------------------------

export const treeFor = (slice: GraphSlice, id: EntityId): TreeNode => familyTree(slice, id);
export const ownerOf = (slice: GraphSlice, id: EntityId) => ultimateOwner(slice, id);

/** Roles this entity holds across the firm's book. */
export function rolesOf(firm: Firm, entityId: EntityId) {
  return firm.parties
    .filter((p) => p.entityId === entityId)
    .map((p) => ({ ...p, matter: firm.matterById.get(p.matterId) }));
}

/**
 * Registry coverage (story 122, D5).
 *
 * `register` is the honest figure, measured over the whole file at seed time.
 * `book` is 100% by construction — the book was sampled from groups that already
 * had edges — and is reported only so the UI can say so out loud.
 */
export function coverage(slice: GraphSlice, firm: Firm) {
  const withEdge = new Set<EntityId>();
  for (const r of slice.relationships) {
    withEdge.add(r.fromEntityId);
    withEdge.add(r.toEntityId);
  }
  const inBook = new Set(firm.parties.map((p) => p.entityId));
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
    register: book.meta.register,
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
