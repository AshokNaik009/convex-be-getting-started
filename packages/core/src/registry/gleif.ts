/**
 * GLEIF Registry Adapter (pure parsing and normalisation).
 *
 * D3 — this adapter OBSERVES. It does not emit change sets.
 *
 * A GLEIF delta is a *record-touched* feed, not an *ownership-changed* feed. In the
 * 2026-08-29 LastDay RR delta, 1,084 rows carried parent relationships; only 99
 * described a relationship that began in 2026. The rest were present because
 * `Registration.LastUpdateDate` was bumped by annual re-certification.
 *
 * Emitting one ChangeSet per delta row would produce ~90% false parent-change
 * alerts — the alert-fatigue failure the PRD names as its primary product risk,
 * arriving down the path the PRD calls most reliable. Instead these become plain
 * observations, `assertRelationship` is value-idempotent, and the Change Detector
 * does the only diffing in the system.
 */

import type {
  Confidence,
  Instant,
  Lei,
  Relationship,
  RegistryCitation,
} from '../types.js';

export type RrRow = Record<string, string>;

/** Relationship types in the RR file that denote corporate ownership. */
export const OWNERSHIP_TYPES = {
  direct: 'IS_DIRECTLY_CONSOLIDATED_BY',
  ultimate: 'IS_ULTIMATELY_CONSOLIDATED_BY',
} as const;

export interface RrPeriod {
  startDate?: string | undefined;
  endDate?: string | undefined;
}

/**
 * Extract the relationship period from an RR row.
 *
 * NON-OBVIOUS AND LOAD-BEARING. `Relationship.Period.N` slots are UNORDERED. In the
 * 2026-08-29 LastDay parent rows, `Period.1` is ACCOUNTING_PERIOD 716 times and
 * RELATIONSHIP_PERIOD only 367 times.
 *
 * Positional parsing WORKS on roughly a third of rows and silently writes wrong
 * `validFrom` dates on the rest, corrupting the bitemporal axis D4 says cannot be
 * retrofitted. The period must be selected by matching `periodType`, never by index.
 */
export function relationshipPeriod(row: RrRow): RrPeriod {
  for (let i = 1; i <= 5; i++) {
    if (row[`Relationship.Period.${i}.periodType`] === 'RELATIONSHIP_PERIOD') {
      return {
        startDate: row[`Relationship.Period.${i}.startDate`] || undefined,
        endDate: row[`Relationship.Period.${i}.endDate`] || undefined,
      };
    }
  }
  return {};
}

export interface RegistryObservation {
  childLei: Lei;
  parentLei: Lei;
  /** Whether the register asserts this is the direct or the ultimate parent. */
  level: 'direct' | 'ultimate';
  validFrom: Instant;
  validTo?: Instant | undefined;
  /**
   * The filer stopped re-certifying (D10). The edge decays; it is NEVER retracted
   * on this signal alone, because retracting a parent edge is the one move that
   * turns `hard` into `clear`.
   */
  stale: boolean;
  /** Positive evidence the relationship ended, as opposed to merely lapsing. */
  ended: boolean;
  citation: RegistryCitation;
}

export interface ParseOptions {
  /** Stable publisher-hosted URL of the file these rows came from. */
  fileUrl: string;
  publishDate: string;
  /** Injected so parsing stays pure and testable. */
  hash: (input: string) => string;
}

function isoDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Normalise one RR row into an observation, or undefined when the row is not an
 * ownership relationship we model.
 */
export function parseRow(row: RrRow, opts: ParseOptions): RegistryObservation | undefined {
  const type = row['Relationship.RelationshipType'];
  const level =
    type === OWNERSHIP_TYPES.direct
      ? ('direct' as const)
      : type === OWNERSHIP_TYPES.ultimate
        ? ('ultimate' as const)
        : undefined;
  if (!level) return undefined;

  const childLei = row['Relationship.StartNode.NodeID'];
  const parentLei = row['Relationship.EndNode.NodeID'];
  if (!childLei || !parentLei) return undefined;

  // GLEIF models the child as the start node: "X IS_DIRECTLY_CONSOLIDATED_BY Y"
  // means Y is X's parent. Reversing this inverts every ownership chain in the book.
  const period = relationshipPeriod(row);
  const validFrom = isoDate(period.startDate);
  if (!validFrom) return undefined;

  const registrationStatus = row['Registration.RegistrationStatus'] ?? '';
  const relationshipStatus = row['Relationship.RelationshipStatus'] ?? '';
  const deletedAt = isoDate(row['DeletedAt']);
  const validTo = isoDate(period.endDate);

  const raw = JSON.stringify(row);

  return {
    childLei,
    parentLei,
    level,
    validFrom,
    validTo,
    // LAPSED means the filer stopped re-certifying. It does NOT mean ownership ended.
    stale: registrationStatus === 'LAPSED',
    // These DO say the relationship ended: an explicit end date, an inactive
    // relationship, or a withdrawn record.
    ended: Boolean(validTo) || relationshipStatus === 'INACTIVE' || Boolean(deletedAt),
    citation: {
      kind: 'registry',
      fileUrl: opts.fileUrl,
      publishDate: opts.publishDate,
      recordHash: opts.hash(raw),
      rawRow: raw,
    },
  };
}

export function parseRows(rows: Iterable<RrRow>, opts: ParseOptions): RegistryObservation[] {
  const out: RegistryObservation[] = [];
  for (const row of rows) {
    const obs = parseRow(row, opts);
    if (obs) out.push(obs);
  }
  return out;
}

export interface ToRelationshipOptions {
  /** Resolves an LEI to the entity it is bound to (D5). Unbound LEIs are skipped. */
  entityIdForLei: (lei: Lei) => string | undefined;
  /** Knowledge time: when Adverse learned this. */
  assertedAt: Instant;
  id: (obs: RegistryObservation) => string;
}

/**
 * Turn observations into relationships ready for `assertRelationship`.
 *
 * Registry facts are `sourceAuthority: 'registry'` — the highest tier — and
 * `confidence: 'high'`, because the register is stating its own record rather
 * than inferring. A stale record keeps registry authority but drops to medium
 * confidence: the source is still authoritative, it has simply stopped vouching.
 */
export function toRelationships(
  observations: readonly RegistryObservation[],
  opts: ToRelationshipOptions,
): Relationship[] {
  const out: Relationship[] = [];

  for (const obs of observations) {
    // Both levels become edges, of DIFFERENT kinds.
    //
    // D9 originally kept only direct hops and derived the ultimate owner by
    // traversal. Measured against the real golden copy that loses the top of the
    // group for 13,610 entities — 10.3% of everything GLEIF covers at Level 2,
    // Headway Ltd in the ADNOC chain among them — because the register publishes
    // an ultimate parent for them and no direct parent at all.
    //
    // Traversal still prefers the published chain and uses the ultimate claim only
    // to bridge a gap, so the two never compete as sources of truth.
    const from = opts.entityIdForLei(obs.childLei);
    const to = opts.entityIdForLei(obs.parentLei);
    if (!from || !to) continue;

    const confidence: Confidence = obs.stale ? 'medium' : 'high';

    out.push({
      id: opts.id(obs),
      fromEntityId: from,
      toEntityId: to,
      kind: obs.level === 'direct' ? 'parent' : 'ultimate-parent',
      sourceAuthority: 'registry',
      confidence,
      discoveredBy: 'registry',
      evidence: obs.citation,
      validFrom: obs.validFrom,
      validTo: obs.ended ? obs.validTo : undefined,
      assertedAt: opts.assertedAt,
      stale: obs.stale,
    });
  }

  return out;
}

/**
 * Ultimate-parent observations, kept separately so a registry claim about the
 * ultimate parent can be reconciled against the chain the graph derives.
 * A disagreement between the two is a real finding, not a bug to be smoothed over.
 */
export function ultimateClaims(
  observations: readonly RegistryObservation[],
): Array<{ childLei: Lei; parentLei: Lei; validFrom: Instant }> {
  return observations
    .filter((o) => o.level === 'ultimate')
    .map((o) => ({ childLei: o.childLei, parentLei: o.parentLei, validFrom: o.validFrom }));
}
