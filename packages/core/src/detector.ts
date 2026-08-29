/**
 * Change Detector (pure) — the module the product rests on.
 *
 * diff(before, after) -> ChangeSet
 * classify(change)    -> material | immaterial
 *
 * D6 — diffs each entity's DERIVED ULTIMATE OWNER, not just published edges.
 * GLEIF published exactly two rows when ADNOC acquired Navig8 Topco on 2026-08-24,
 * but Topco's whole subtree changed ultimate owner and the register never says so.
 * Diffing only published edges misses a subsidiary two levels below the acquired
 * company — the exact failure in the PRD's first paragraph.
 *
 * The false-positive cases matter more than the true-positive ones. An over-firing
 * detector trains analysts to ignore alerts, which fails silently and is
 * unrecoverable: the product looks alive while delivering nothing.
 */

import type { EntityId, GraphSlice, Instant, Relationship } from './types.js';
import { ultimateOwner, parentsOf } from './graph.js';

export type Materiality = 'material' | 'immaterial';

export type ChangeKind =
  | 'ultimate-parent-gained'
  | 'ultimate-parent-changed'
  | 'ultimate-parent-lost'
  | 'immediate-parent-gained'
  | 'immediate-parent-changed'
  | 'immediate-parent-lost'
  | 'controlling-shareholder-added'
  | 'director-rotation'
  | 'name-changed'
  | 'address-changed'
  | 'confidence-changed'
  | 'went-stale';

export interface Change {
  entityId: EntityId;
  kind: ChangeKind;
  before?: EntityId | string | undefined;
  after?: EntityId | string | undefined;
  materiality: Materiality;
  /** When the change happened in the world, from the source's own dating. */
  occurredAt?: Instant | undefined;
  /** When Adverse detected it. The gap is the firm's exposure window. */
  detectedAt: Instant;
  evidence?: Relationship | undefined;
  reason: string;
}

export interface ChangeSet {
  changes: Change[];
  /** Entities whose ultimate owner moved. The blast radius of a corporate action. */
  affectedEntityIds: EntityId[];
  material: boolean;
}

/**
 * Materiality policy, stated once and in one place.
 *
 * A rebrand, an address correction, a director rotation or a confidence tweak is
 * immaterial: recorded for history, never alerted. A change of immediate or
 * ultimate parent, or a new controlling shareholder, is material.
 */
const MATERIAL_KINDS = new Set<ChangeKind>([
  'ultimate-parent-gained',
  'ultimate-parent-changed',
  'ultimate-parent-lost',
  'immediate-parent-gained',
  'immediate-parent-changed',
  'immediate-parent-lost',
  'controlling-shareholder-added',
]);

export function classify(kind: ChangeKind): Materiality {
  return MATERIAL_KINDS.has(kind) ? 'material' : 'immaterial';
}

function bestParent(slice: GraphSlice, entityId: EntityId): Relationship | undefined {
  const parents = parentsOf(slice, entityId);
  if (parents.length === 0) return undefined;
  const rank = (r: Relationship) =>
    r.sourceAuthority === 'registry' ? 3 : r.sourceAuthority === 'published' ? 2 : 1;
  return parents.reduce((a, b) => (rank(b) > rank(a) ? b : a));
}

export interface DiffOptions {
  detectedAt: Instant;
  /** Restrict the diff to these entities. Defaults to the union of both slices. */
  entityIds?: readonly EntityId[] | undefined;
}

/**
 * Diff two states of the graph.
 *
 * Both slices must be taken on the same lens. Detection uses the 'known' lens
 * (D9): it is about what the firm learned, not what was retroactively true.
 */
export function diff(before: GraphSlice, after: GraphSlice, opts: DiffOptions): ChangeSet {
  const ids = new Set<EntityId>(
    opts.entityIds ?? [...before.entities.keys(), ...after.entities.keys()],
  );

  const changes: Change[] = [];
  const affected = new Set<EntityId>();

  for (const entityId of ids) {
    // --- Ultimate ownership, computed transitively on both sides (D6) ----------
    const beforeOwner = ultimateOwner(before, entityId);
    const afterOwner = ultimateOwner(after, entityId);

    const hadOwner = beforeOwner.ultimateOwner !== entityId;
    const hasOwner = afterOwner.ultimateOwner !== entityId;

    if (!hadOwner && hasOwner) {
      const edge = afterOwner.path[afterOwner.path.length - 1];
      changes.push({
        entityId,
        kind: 'ultimate-parent-gained',
        after: afterOwner.ultimateOwner,
        materiality: 'material',
        occurredAt: edge?.validFrom,
        detectedAt: opts.detectedAt,
        evidence: edge,
        reason: `Acquired an ultimate parent (${nameOf(after, afterOwner.ultimateOwner)}) where it previously had none.`,
      });
      affected.add(entityId);
    } else if (hadOwner && !hasOwner) {
      changes.push({
        entityId,
        kind: 'ultimate-parent-lost',
        before: beforeOwner.ultimateOwner,
        materiality: 'material',
        detectedAt: opts.detectedAt,
        reason: `No longer has an ultimate parent; was ${nameOf(before, beforeOwner.ultimateOwner)}.`,
      });
      affected.add(entityId);
    } else if (
      hadOwner &&
      hasOwner &&
      beforeOwner.ultimateOwner !== afterOwner.ultimateOwner
    ) {
      const edge = afterOwner.path[afterOwner.path.length - 1];
      changes.push({
        entityId,
        kind: 'ultimate-parent-changed',
        before: beforeOwner.ultimateOwner,
        after: afterOwner.ultimateOwner,
        materiality: 'material',
        occurredAt: edge?.validFrom,
        detectedAt: opts.detectedAt,
        evidence: edge,
        reason: `Ultimate parent changed from ${nameOf(before, beforeOwner.ultimateOwner)} to ${nameOf(after, afterOwner.ultimateOwner)}.`,
      });
      affected.add(entityId);
    }

    // --- Immediate parent -----------------------------------------------------
    const beforeParent = bestParent(before, entityId);
    const afterParent = bestParent(after, entityId);

    if (!beforeParent && afterParent) {
      changes.push({
        entityId,
        kind: 'immediate-parent-gained',
        after: afterParent.toEntityId,
        materiality: 'material',
        occurredAt: afterParent.validFrom,
        detectedAt: opts.detectedAt,
        evidence: afterParent,
        reason: `Acquired an immediate parent (${nameOf(after, afterParent.toEntityId)}).`,
      });
      affected.add(entityId);
    } else if (beforeParent && !afterParent) {
      changes.push({
        entityId,
        kind: 'immediate-parent-lost',
        before: beforeParent.toEntityId,
        materiality: 'material',
        detectedAt: opts.detectedAt,
        reason: `Immediate parent ${nameOf(before, beforeParent.toEntityId)} no longer asserted.`,
      });
      affected.add(entityId);
    } else if (
      beforeParent &&
      afterParent &&
      beforeParent.toEntityId !== afterParent.toEntityId
    ) {
      changes.push({
        entityId,
        kind: 'immediate-parent-changed',
        before: beforeParent.toEntityId,
        after: afterParent.toEntityId,
        materiality: 'material',
        occurredAt: afterParent.validFrom,
        detectedAt: opts.detectedAt,
        evidence: afterParent,
        reason: `Immediate parent changed from ${nameOf(before, beforeParent.toEntityId)} to ${nameOf(after, afterParent.toEntityId)}.`,
      });
      affected.add(entityId);
    } else if (beforeParent && afterParent) {
      // Same edge on both sides. These are the cases that must stay SILENT.
      if (beforeParent.confidence !== afterParent.confidence) {
        changes.push({
          entityId,
          kind: 'confidence-changed',
          before: beforeParent.confidence,
          after: afterParent.confidence,
          materiality: 'immaterial',
          detectedAt: opts.detectedAt,
          reason: 'Confidence moved on an unchanged relationship.',
        });
      }
      if ((beforeParent.stale ?? false) !== (afterParent.stale ?? false)) {
        changes.push({
          entityId,
          kind: 'went-stale',
          materiality: 'immaterial',
          detectedAt: opts.detectedAt,
          reason:
            'Registry stopped re-certifying this relationship. Ownership is not asserted to have ended (D10).',
        });
      }
    }

    // --- Entity attributes ----------------------------------------------------
    const beforeEntity = before.entities.get(entityId);
    const afterEntity = after.entities.get(entityId);
    if (beforeEntity && afterEntity && beforeEntity.legalName !== afterEntity.legalName) {
      changes.push({
        entityId,
        kind: 'name-changed',
        before: beforeEntity.legalName,
        after: afterEntity.legalName,
        materiality: 'immaterial',
        detectedAt: opts.detectedAt,
        reason: 'Legal name changed; the Resolver canonicalises both to the same entity.',
      });
    }
  }

  // Changes are ordered by when they happened in the world, not by ingest order,
  // so out-of-order arrival produces the same history as in-order arrival.
  changes.sort((a, b) => {
    const at = a.occurredAt ?? a.detectedAt;
    const bt = b.occurredAt ?? b.detectedAt;
    return at < bt ? -1 : at > bt ? 1 : 0;
  });

  return {
    changes,
    affectedEntityIds: [...affected],
    material: changes.some((c) => c.materiality === 'material'),
  };
}

function nameOf(slice: GraphSlice, id: EntityId): string {
  return slice.entities.get(id)?.legalName ?? id;
}

/**
 * Group a change set into corporate actions (D6).
 *
 * One acquisition high in a large group must produce ONE alert naming every
 * affected entity, not hundreds of alerts. Changes are grouped by the ultimate
 * owner they moved to, which is the signature of a single corporate action.
 */
export interface CorporateActionGroup {
  newUltimateOwner: EntityId;
  occurredAt?: Instant | undefined;
  entityIds: EntityId[];
  changes: Change[];
}

export function groupIntoActions(set: ChangeSet): CorporateActionGroup[] {
  const groups = new Map<EntityId, CorporateActionGroup>();

  for (const change of set.changes) {
    if (change.materiality !== 'material') continue;
    if (change.kind !== 'ultimate-parent-gained' && change.kind !== 'ultimate-parent-changed') {
      continue;
    }
    const owner = String(change.after);
    let group = groups.get(owner);
    if (!group) {
      group = { newUltimateOwner: owner, occurredAt: change.occurredAt, entityIds: [], changes: [] };
      groups.set(owner, group);
    }
    group.entityIds.push(change.entityId);
    group.changes.push(change);
    // The action's date is the earliest world-date among its constituent changes.
    if (change.occurredAt && (!group.occurredAt || change.occurredAt < group.occurredAt)) {
      group.occurredAt = change.occurredAt;
    }
  }

  return [...groups.values()];
}

/** Days between a change happening and Adverse detecting it. The exposure window. */
export function exposureWindowDays(change: Change): number | undefined {
  if (!change.occurredAt) return undefined;
  const occurred = Date.parse(change.occurredAt);
  const detected = Date.parse(change.detectedAt);
  if (Number.isNaN(occurred) || Number.isNaN(detected)) return undefined;
  return Math.max(0, Math.round((detected - occurred) / 86_400_000));
}
