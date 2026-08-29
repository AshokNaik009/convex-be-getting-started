/**
 * Temporal Entity Graph (pure slicing and traversal).
 *
 * The storage layer owns durability; everything here is a pure function over a
 * relationship set, so it is tested with plain fixtures and no database.
 *
 * D4 — bitemporal. Every relationship carries two independent axes:
 *   validFrom / validTo       when the ownership held IN THE WORLD
 *   assertedAt / retractedAt  when Adverse LEARNED it
 *
 * D9 — transitive closure is computed on read. There is no materialised derived
 * table, so there is nothing to invalidate and nothing to drift.
 */

import type {
  EntityId,
  Entity,
  GraphSlice,
  Instant,
  Relationship,
  TemporalLens,
} from './types.js';

function lte(a: Instant, b: Instant): boolean {
  return a <= b;
}

/**
 * True when the relationship should appear in a slice taken at `at` on `lens`.
 *
 * The two lenses answer genuinely different questions and must not be conflated:
 *   'known' — what had Adverse learned by this instant? (the audit question)
 *   'true'  — what held in the world at this instant?   (the history question)
 */
export function visibleAt(rel: Relationship, at: Instant, lens: TemporalLens): boolean {
  if (lens === 'known') {
    if (!lte(rel.assertedAt, at)) return false;
    if (rel.retractedAt !== undefined && lte(rel.retractedAt, at)) return false;
    return true;
  }
  if (!lte(rel.validFrom, at)) return false;
  if (rel.validTo !== undefined && lte(rel.validTo, at)) return false;
  // A fact later retracted as mistaken was never true, so it leaves the 'true' lens too.
  if (rel.retractedAt !== undefined && lte(rel.retractedAt, at)) return false;
  return true;
}

export interface SliceInput {
  at: Instant;
  lens: TemporalLens;
  entities: Iterable<Entity>;
  relationships: Iterable<Relationship>;
}

export function sliceAt(input: SliceInput): GraphSlice {
  const entities = new Map<EntityId, Entity>();
  for (const e of input.entities) entities.set(e.id, e);
  const relationships = [...input.relationships].filter((r) =>
    visibleAt(r, input.at, input.lens),
  );
  return { at: input.at, lens: input.lens, entities, relationships };
}

/**
 * Value identity of a relationship, ignoring when it was recorded.
 *
 * D3 depends on this: `assert` is value-idempotent, so a GLEIF re-certification of
 * an unchanged parent writes nothing. Without it, ~90% of delta rows would land as
 * new assertions and every one would look like a change.
 */
export function valueKey(rel: Relationship): string {
  return [rel.fromEntityId, rel.toEntityId, rel.kind, rel.validFrom].join('|');
}

export interface AssertOptions {
  /** Instant the assertion is being made (knowledge time). */
  now: Instant;
}

export interface AssertResult {
  relationships: Relationship[];
  /** What actually happened, so callers need not diff to find out. */
  outcome: 'inserted' | 'noop' | 'superseded';
}

/**
 * Assert a relationship into a set, value-idempotently (D3).
 *
 * - identical value already present and live -> noop
 * - a live edge of the same kind from the same entity to a DIFFERENT target ->
 *   the old edge is closed off (never deleted) and the new one inserted
 * - otherwise -> inserted
 *
 * Nothing is ever destructively updated: a superseded relationship is closed, so
 * every assertion the graph has ever made remains reconstructable.
 */
export function assertRelationship(
  existing: readonly Relationship[],
  incoming: Relationship,
  opts: AssertOptions,
): AssertResult {
  const live = existing.filter((r) => r.retractedAt === undefined);

  const identical = live.find((r) => valueKey(r) === valueKey(incoming));
  if (identical) {
    // Same fact, said again. Confidence or staleness may have moved; the edge itself has not.
    if (
      identical.confidence === incoming.confidence &&
      identical.sourceAuthority === incoming.sourceAuthority &&
      (identical.stale ?? false) === (incoming.stale ?? false)
    ) {
      return { relationships: [...existing], outcome: 'noop' };
    }
    const updated = existing.map((r) =>
      r.id === identical.id
        ? {
            ...r,
            confidence: incoming.confidence,
            sourceAuthority: incoming.sourceAuthority,
            stale: incoming.stale ?? false,
          }
        : r,
    );
    return { relationships: updated, outcome: 'noop' };
  }

  // Singular relationships (an entity has one immediate parent, one ultimate parent)
  // supersede rather than accumulate. Directors and shareholders do not.
  const singular = incoming.kind === 'parent' || incoming.kind === 'lei-bind';
  if (!singular) {
    return { relationships: [...existing, incoming], outcome: 'inserted' };
  }

  const prior = live.find(
    (r) => r.fromEntityId === incoming.fromEntityId && r.kind === incoming.kind,
  );
  if (!prior) {
    return { relationships: [...existing, incoming], outcome: 'inserted' };
  }

  // D10 — a lower-authority claim never overwrites a registry fact. Both are kept
  // and the disagreement is surfaced rather than silently resolved.
  const priorRank = prior.sourceAuthority === 'registry' ? 3 : prior.sourceAuthority === 'published' ? 2 : 1;
  const incomingRank =
    incoming.sourceAuthority === 'registry' ? 3 : incoming.sourceAuthority === 'published' ? 2 : 1;
  if (incomingRank < priorRank) {
    return { relationships: [...existing, incoming], outcome: 'inserted' };
  }

  const superseded = existing.map((r) =>
    r.id === prior.id ? { ...r, retractedAt: opts.now, supersededBy: incoming.id } : r,
  );
  return { relationships: [...superseded, incoming], outcome: 'superseded' };
}

/**
 * Edges usable for a verdict.
 *
 * D14 — a disputed edge is excluded from traversal entirely. D10 — a stale edge is
 * NOT excluded: it keeps asserting its parent, because dropping it is the one move
 * that turns `hard` into `clear`, and no evidence has arrived saying ownership ended.
 */
function traversable(slice: GraphSlice): Relationship[] {
  return slice.relationships.filter(
    (r) => !r.disputed && (r.kind === 'parent' || r.kind === 'ultimate-parent'),
  );
}

/**
 * Adjacency built once per slice.
 *
 * Every traversal helper below used to re-filter the whole relationship array on
 * each call, so a hop cost O(edges). A book-wide scan makes on the order of
 * clients x parties traversals, which turned a 1,464-edge graph into a four-second
 * scan — long enough that the UI recomputes visibly. The slice is immutable and
 * already the unit these functions operate on, so the index is keyed to it and
 * dies with it. Behaviour is unchanged; only the constant factor moves.
 */
interface SliceIndex {
  parents: Map<EntityId, Relationship[]>;
  ultimateClaims: Map<EntityId, Relationship[]>;
  children: Map<EntityId, Relationship[]>;
}

const SLICE_INDEX = new WeakMap<GraphSlice, SliceIndex>();

function indexOf(slice: GraphSlice): SliceIndex {
  const cached = SLICE_INDEX.get(slice);
  if (cached) return cached;

  const index: SliceIndex = { parents: new Map(), ultimateClaims: new Map(), children: new Map() };
  const push = (m: Map<EntityId, Relationship[]>, k: EntityId, v: Relationship) => {
    const cur = m.get(k);
    if (cur) cur.push(v);
    else m.set(k, [v]);
  };

  for (const rel of traversable(slice)) {
    push(rel.kind === 'parent' ? index.parents : index.ultimateClaims, rel.fromEntityId, rel);
    push(index.children, rel.toEntityId, rel);
  }

  SLICE_INDEX.set(slice, index);
  return index;
}

const EMPTY: readonly Relationship[] = [];

/** Immediate (single-hop) parents of an entity in this slice. */
export function parentsOf(slice: GraphSlice, entityId: EntityId): Relationship[] {
  return [...(indexOf(slice).parents.get(entityId) ?? EMPTY)];
}

/**
 * A register's claim about the top of this entity's group.
 *
 * Kept distinct from `parentsOf` because it summarises an unpublished chain rather
 * than naming a single hop — it is used to bridge a gap, never to shorten a chain
 * the graph can already walk.
 */
export function ultimateClaimsOf(slice: GraphSlice, entityId: EntityId): Relationship[] {
  return [...(indexOf(slice).ultimateClaims.get(entityId) ?? EMPTY)];
}

/** Immediate children of an entity in this slice, by any ownership edge. */
export function childrenOf(slice: GraphSlice, entityId: EntityId): Relationship[] {
  return [...(indexOf(slice).children.get(entityId) ?? EMPTY)];
}

export interface OwnerPath {
  ultimateOwner: EntityId;
  /** Edges walked from the entity up to the ultimate owner, in order. */
  path: Relationship[];
}

/**
 * Walk up to the ultimate owner (D9), computed on read.
 *
 * Cycle-safe: ownership structures contain genuine cycles (cross-holdings), and a
 * naive walk hangs on them. On encountering a cycle the walk stops and returns the
 * highest entity reached, which is the readable answer rather than an error.
 */
export function ultimateOwner(slice: GraphSlice, entityId: EntityId): OwnerPath {
  const seen = new Set<EntityId>([entityId]);
  const path: Relationship[] = [];
  let current = entityId;

  for (;;) {
    // Walk single ownership hops as far as they go. A published chain is always
    // preferred over a summary of one, because it shows its working.
    const parents = parentsOf(slice, current);

    // Where the direct chain runs out, fall back to a register's claim about the
    // top of the group. Without this, 10.3% of GLEIF-covered entities lose their
    // link to the ultimate owner entirely.
    const candidates = parents.length > 0 ? parents : ultimateClaimsOf(slice, current);
    if (candidates.length === 0) break;

    // Where sources disagree, the highest-authority claim is the one traversal
    // returns. The conflicting claim is retained in the slice and surfaced
    // elsewhere; it is never silently discarded.
    const best = candidates.reduce((a, b) => {
      const rank = (r: Relationship) =>
        r.sourceAuthority === 'registry' ? 3 : r.sourceAuthority === 'published' ? 2 : 1;
      return rank(b) > rank(a) ? b : a;
    });

    if (seen.has(best.toEntityId)) break;
    seen.add(best.toEntityId);
    path.push(best);
    current = best.toEntityId;
  }

  return { ultimateOwner: current, path };
}

/**
 * Every entity reachable from `entityId` through ownership, in either direction.
 * Terminates on cycles and does not duplicate nodes reached by diamond ownership.
 */
export function relatedEntities(slice: GraphSlice, entityId: EntityId): EntityId[] {
  const seen = new Set<EntityId>([entityId]);
  const queue: EntityId[] = [entityId];

  while (queue.length) {
    const current = queue.shift()!;
    for (const rel of parentsOf(slice, current)) {
      if (!seen.has(rel.toEntityId)) {
        seen.add(rel.toEntityId);
        queue.push(rel.toEntityId);
      }
    }
    for (const rel of childrenOf(slice, current)) {
      if (!seen.has(rel.fromEntityId)) {
        seen.add(rel.fromEntityId);
        queue.push(rel.fromEntityId);
      }
    }
  }

  seen.delete(entityId);
  return [...seen];
}

export interface TreeNode {
  entityId: EntityId;
  legalName: string;
  edge?: Relationship | undefined;
  children: TreeNode[];
  /** Set when this node repeats one already rendered above (diamond or cycle). */
  repeated?: boolean;
}

/**
 * Family tree rooted at the ultimate owner.
 *
 * Diamond ownership does not duplicate a node's subtree: the second arrival is
 * marked `repeated` and not expanded, which keeps unusual-but-legitimate
 * structures readable rather than exploding them.
 */
export function familyTree(slice: GraphSlice, entityId: EntityId): TreeNode {
  const root = ultimateOwner(slice, entityId).ultimateOwner;
  const expanded = new Set<EntityId>();

  const build = (id: EntityId, edge?: Relationship): TreeNode => {
    const name = slice.entities.get(id)?.legalName ?? id;
    if (expanded.has(id)) {
      return { entityId: id, legalName: name, edge, children: [], repeated: true };
    }
    expanded.add(id);

    // Same rule as `ultimateOwner`: the published chain is preferred, and a
    // register's claim about the top of a group is used only where the direct
    // chain runs out. Without it the tree hangs a subsidiary in two places at
    // once — under its real parent, and again under the group's head because the
    // register also names that head — which reads as two companies rather than
    // one seen from two angles. `repeated` keeps that correct but not legible.
    const edges = childrenOf(slice, id).filter(
      (rel) => rel.kind !== 'ultimate-parent' || parentsOf(slice, rel.fromEntityId).length === 0,
    );

    const children = edges.map((rel) => build(rel.fromEntityId, rel));
    return { entityId: id, legalName: name, edge, children };
  };

  return build(root);
}

export interface TimelineEntry {
  relationship: Relationship;
  event: 'asserted' | 'retracted';
  at: Instant;
}

/** Ownership history for an entity. Returns an empty timeline rather than erroring. */
export function history(
  relationships: readonly Relationship[],
  entityId: EntityId,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  for (const rel of relationships) {
    if (rel.fromEntityId !== entityId && rel.toEntityId !== entityId) continue;
    entries.push({ relationship: rel, event: 'asserted', at: rel.assertedAt });
    if (rel.retractedAt !== undefined) {
      entries.push({ relationship: rel, event: 'retracted', at: rel.retractedAt });
    }
  }
  return entries.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * Parent claims that disagree, retained side by side (never silently resolved).
 * Returned so the UI can present them for adjudication.
 */
export function conflictingParentClaims(
  slice: GraphSlice,
  entityId: EntityId,
): Relationship[] {
  const parents = parentsOf(slice, entityId);
  const targets = new Set(parents.map((r) => r.toEntityId));
  return targets.size > 1 ? parents : [];
}
