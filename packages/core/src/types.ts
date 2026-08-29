/**
 * Core domain types.
 *
 * Framework-free by design (D1): no imports from Convex, React, or any provider SDK.
 * Everything here is consumed by the backend and the desktop shell alike, and is
 * exercised by plain Vitest against fixture tables.
 */

export type EntityId = string;
export type MatterId = string;
export type Lei = string;

/** ISO-8601 date-time. Kept as a branded string so date handling stays explicit. */
export type Instant = string;

// ---------------------------------------------------------------------------
// Authority and confidence (D12)
//
// These are deliberately distinct. Confidence expresses how sure a source is;
// authority expresses how much that source's word is worth. A registry assertion
// is high-authority even when the underlying record is old, and an agent finding
// is low-authority even when the agent is certain.
// ---------------------------------------------------------------------------

export type SourceAuthority = 'registry' | 'published' | 'inferred';
export type Confidence = 'high' | 'medium' | 'low';

export const AUTHORITY_SCORE: Record<SourceAuthority, number> = {
  registry: 3,
  published: 2,
  inferred: 1,
};

export const CONFIDENCE_SCORE: Record<Confidence, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

export type DiscoveredBy = 'registry' | 'context' | 'devin' | 'human';

// ---------------------------------------------------------------------------
// Evidence (D11) — typed by source rather than uniformly snapshotted.
// ---------------------------------------------------------------------------

export interface RegistryCitation {
  kind: 'registry';
  /** Stable publisher-hosted URL of the file the fact was read from. */
  fileUrl: string;
  publishDate: string;
  /** Hash of the raw record, so the exact row can be proven unaltered. */
  recordHash: string;
  rawRow: string;
}

export interface PageSnapshot {
  kind: 'page';
  url: string;
  capturedAt: Instant;
  /** Reference into file storage holding the single-file HTML capture. */
  storageRef: string;
}

export type Evidence = RegistryCitation | PageSnapshot;

// ---------------------------------------------------------------------------
// Relationships — bitemporal (D4)
//
// Two independent axes:
//   validFrom / validTo       when the ownership held IN THE WORLD
//   assertedAt / retractedAt  when Adverse LEARNED it
//
// Single-axis breaks story 75: asOf(March) would return facts discovered in
// August, so a reconstruction shown to a regulator claims the firm knew things
// it could not have known.
// ---------------------------------------------------------------------------

/**
 * `parent` is a single ownership hop. `ultimate-parent` is a register's assertion
 * about the top of the group, which is NOT the same claim.
 *
 * Both are needed. GLEIF publishes an ultimate parent with no direct parent for
 * 13,610 entities — 10.3% of everything it covers at Level 2, including Headway
 * Ltd in the ADNOC chain. Modelling only direct hops silently loses the link to
 * the top of the group for a tenth of the register's coverage, which is precisely
 * the "three levels up" case the product exists to catch.
 */
export type RelationshipKind =
  | 'parent'
  | 'ultimate-parent'
  | 'subsidiary'
  | 'director'
  | 'shareholder'
  | 'lei-bind';

export interface Relationship {
  id: string;
  fromEntityId: EntityId;
  toEntityId: EntityId;
  kind: RelationshipKind;

  sourceAuthority: SourceAuthority;
  confidence: Confidence;
  discoveredBy: DiscoveredBy;
  evidence?: Evidence;

  // World time
  validFrom: Instant;
  validTo?: Instant | undefined;

  // Knowledge time
  assertedAt: Instant;
  retractedAt?: Instant | undefined;

  supersededBy?: string | undefined;

  /**
   * The registry stopped vouching for this claim (D10). A stale edge remains in
   * traversal and keeps asserting its parent — it simply cannot support a NEW
   * hard verdict on its own. It must never be retracted on staleness alone,
   * because retracting a parent edge is the one move that turns hard into clear.
   */
  stale?: boolean | undefined;

  /** Analyst asserted this edge is wrong (D14). Excluded from verdict traversal. */
  disputed?: boolean | undefined;
}

export interface Entity {
  id: EntityId;
  legalName: string;
  displayName?: string | undefined;
  domain?: string | undefined;
  jurisdiction?: string | undefined;
  country?: string | undefined;
  lei?: Lei | undefined;
}

// ---------------------------------------------------------------------------
// Graph slice — the unit the pure modules operate on.
// ---------------------------------------------------------------------------

export type TemporalLens = 'known' | 'true';

export interface GraphSlice {
  /** The instant this slice was taken at, on the axis named by `lens`. */
  at: Instant;
  lens: TemporalLens;
  entities: ReadonlyMap<EntityId, Entity>;
  relationships: readonly Relationship[];
}

// ---------------------------------------------------------------------------
// Matters and parties
// ---------------------------------------------------------------------------

export type PartyRole = 'client' | 'adverse' | 'related';

export interface Party {
  matterId: MatterId;
  entityId: EntityId;
  role: PartyRole;
}

export interface Matter {
  id: MatterId;
  ref: string;
  name: string;
  leadPartner: string;
  openedAt: Instant;
  closedAt?: Instant | undefined;
}

// ---------------------------------------------------------------------------
// Verdicts (D12)
// ---------------------------------------------------------------------------

export type VerdictStatus = 'clear' | 'possible' | 'hard';

export interface ChainLink {
  fromEntityId: EntityId;
  toEntityId: EntityId;
  relationshipId: string;
  sourceAuthority: SourceAuthority;
  confidence: Confidence;
  stale: boolean;
  /** min(authority, confidence), less 1 if stale, floored at 1. */
  score: number;
}

export interface Verdict {
  status: VerdictStatus;
  /** min(link.score) across the chain; undefined when there is no chain at all. */
  chainScore?: number | undefined;
  matchedPartyIds: EntityId[];
  matterIds: MatterId[];
  chain: ChainLink[];
  reasoning: string;
  /** Flagged when the chain rests on evidence too thin to act on unaided. */
  thin: boolean;
  thresholdVersion: string;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export type UserRole = 'analyst' | 'partner' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface Firm {
  id: string;
  name: string;
  createdAt: Instant;
}

// ---------------------------------------------------------------------------
// Recorded work (story 118)
//
// A Verdict is COMPUTED and immutable: it is what the rubric said about the
// graph at an instant. A Check is RECORDED: it is what a named person did about
// that verdict, when, and why.
//
// Keeping them as one object loses the case that matters most — a partner
// accepting an engagement over a `hard` verdict. That is a legitimate act with a
// written rationale, and it is precisely what a regulator asks to see. If the
// decision overwrites the verdict there is nothing left to show them.
// ---------------------------------------------------------------------------

export type CheckDecision = 'accepted' | 'declined' | 'escalated';

export interface Check {
  id: string;
  entityId: EntityId;
  entityName: string;

  /** What the rubric said. Never edited after the fact. */
  verdictStatus: VerdictStatus;
  chainScore?: number | undefined;
  matterIds: MatterId[];
  reasoning: string;
  thin: boolean;
  thresholdVersion: string;

  runAt: Instant;
  runBy: string;

  /** What a person decided. Absent until someone actually decides. */
  decision?: CheckDecision | undefined;
  decidedAt?: Instant | undefined;
  decidedBy?: string | undefined;
  /** Required when the decision departs from the verdict. */
  rationale?: string | undefined;
  openedMatterId?: MatterId | undefined;
}

// ---------------------------------------------------------------------------
// Alerts as stored rows
//
// `CorporateActionGroup` is derived from a diff and is recomputed on every read.
// An alert is the firm's WORK on that action: who owns it, what state it is in,
// and how it ended. Derived data cannot carry any of that, which is why triage
// needs a row of its own rather than a flag on the group.
// ---------------------------------------------------------------------------

export type AlertStatus = 'open' | 'in-review' | 'resolved';
export type AlertResolution = 'actioned' | 'no-conflict' | 'suppressed';

export interface AlertRecord {
  /** The corporate action's key — stable across recomputation of the diff. */
  id: string;
  status: AlertStatus;
  assigneeId?: string | undefined;

  newUltimateOwnerId: EntityId;
  occurredAt?: Instant | undefined;
  detectedAt: Instant;
  entityIds: EntityId[];
  affectedMatterIds: MatterId[];

  resolution?: AlertResolution | undefined;
  resolvedAt?: Instant | undefined;
  resolvedBy?: string | undefined;
  note?: string | undefined;
}

/**
 * An analyst's assertion that an ownership edge is wrong (D14).
 *
 * Separate from suppression in every respect: it acts on the graph rather than
 * on an alert, its blast radius is every matter rather than one, and it demands
 * a written reason because removing a parent edge is the single move that can
 * turn `hard` into `clear`.
 */
export interface Dispute {
  relationshipId: string;
  reason: string;
  raisedBy: string;
  raisedAt: Instant;
}

/** Hides one alert on one matter. The graph is untouched (D14). */
export interface Suppression {
  alertId: string;
  matterId: MatterId;
  reason?: string | undefined;
  raisedBy: string;
  raisedAt: Instant;
}
