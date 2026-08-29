/**
 * Conflict Engine (pure).
 *
 * check(entity, candidateParties, slice) -> Verdict
 *
 * Performs NO retrieval. Candidate generation happens outside and is passed in,
 * which is what makes this exhaustively testable — and what keeps embeddings out
 * of the verdict. Vector search narrows thousands of parties to a handful; this
 * module then decides deterministically.
 *
 * D12 — weakest-link scoring over a published integer rubric. `hard` blocks an
 * engagement letter: a false `hard` costs a live fee, a false `clear` costs a
 * professional-conduct breach, and they fail in opposite directions. A partner
 * signing the memo must be able to re-derive any verdict on paper, so every
 * number here is a small integer from a table printed in the memo.
 */

import type {
  ChainLink,
  Confidence,
  EntityId,
  GraphSlice,
  MatterId,
  Party,
  Relationship,
  SourceAuthority,
  Verdict,
} from './types.js';
import { AUTHORITY_SCORE, CONFIDENCE_SCORE } from './types.js';
import { ultimateOwner, parentsOf, ultimateClaimsOf } from './graph.js';
import { score as nameScore } from './resolver.js';

export const THRESHOLD_VERSION = 'rubric-1.0.0';

/** Name similarity at or above this is treated as the same company. */
export const NAME_MATCH_STRONG = 0.92;
/** Between this and STRONG is a possible match worth surfacing, not acting on. */
export const NAME_MATCH_WEAK = 0.75;

/**
 * Score one link. min(authority, confidence), less one if stale, floored at 1.
 *
 * D10 — a stale edge is penalised but never dropped. It can no longer support a
 * new `hard` on its own; it can never cause an existing `hard` to become `clear`.
 */
export function linkScore(
  authority: SourceAuthority,
  confidence: Confidence,
  stale: boolean,
): number {
  const base = Math.min(AUTHORITY_SCORE[authority], CONFIDENCE_SCORE[confidence]);
  return Math.max(1, stale ? base - 1 : base);
}

function toChainLink(rel: Relationship): ChainLink {
  const stale = rel.stale ?? false;
  return {
    fromEntityId: rel.fromEntityId,
    toEntityId: rel.toEntityId,
    relationshipId: rel.id,
    sourceAuthority: rel.sourceAuthority,
    confidence: rel.confidence,
    stale,
    score: linkScore(rel.sourceAuthority, rel.confidence, stale),
  };
}

/** chain = min(link) across every link from client to adverse party. */
export function chainScore(chain: readonly ChainLink[]): number | undefined {
  if (chain.length === 0) return undefined;
  return chain.reduce((min, link) => Math.min(min, link.score), Number.POSITIVE_INFINITY);
}

export interface CheckInput {
  /** The entity being checked — the prospective client. */
  entityId: EntityId;
  entityName: string;
  /** Parties across the firm's open matters, pre-narrowed by candidate generation. */
  candidates: readonly Party[];
  slice: GraphSlice;
  /** Matches an analyst has already cleared, which must not re-raise (story 52). */
  clearedPartyIds?: readonly EntityId[] | undefined;
}

interface Hit {
  partyEntityId: EntityId;
  matterId: MatterId;
  chain: ChainLink[];
  score: number;
  why: string;
}

/**
 * Path of ownership edges from `from` up to `to`, if one exists.
 * Returns undefined when they are not connected by ownership.
 */
function pathTo(slice: GraphSlice, from: EntityId, to: EntityId): Relationship[] | undefined {
  const seen = new Set<EntityId>([from]);
  const queue: Array<{ id: EntityId; path: Relationship[] }> = [{ id: from, path: [] }];

  while (queue.length) {
    const { id, path } = queue.shift()!;
    if (id === to) return path;
    // Direct hops first; a register's ultimate-parent claim bridges the gap where
    // the published chain runs out (10.3% of GLEIF-covered entities).
    const direct = parentsOf(slice, id);
    const next = direct.length > 0 ? direct : ultimateClaimsOf(slice, id);
    for (const rel of next) {
      if (seen.has(rel.toEntityId)) continue;
      seen.add(rel.toEntityId);
      queue.push({ id: rel.toEntityId, path: [...path, rel] });
    }
  }
  return undefined;
}

export function check(input: CheckInput): Verdict {
  const { entityId, entityName, candidates, slice } = input;
  const cleared = new Set(input.clearedPartyIds ?? []);

  const adverse = candidates.filter((p) => p.role === 'adverse' && !cleared.has(p.entityId));
  const hits: Hit[] = [];

  const ownOwner = ultimateOwner(slice, entityId);

  for (const party of adverse) {
    // 1. Same entity, directly.
    if (party.entityId === entityId) {
      hits.push({
        partyEntityId: party.entityId,
        matterId: party.matterId,
        chain: [],
        // A direct identity match rests on the firm's own record, which is the
        // strongest evidence there is — no ownership chain to be weakest about.
        score: AUTHORITY_SCORE.registry,
        why: 'The prospective client is itself an adverse party on an open matter.',
      });
      continue;
    }

    // 2. Connected by an ownership chain, in either direction.
    const up = pathTo(slice, entityId, party.entityId);
    const down = pathTo(slice, party.entityId, entityId);
    const path = up ?? down;

    if (path && path.length > 0) {
      const chain = path.map(toChainLink);
      const s = chainScore(chain)!;
      const direction = up
        ? `is owned by ${nameOf(slice, party.entityId)}`
        : `owns ${nameOf(slice, party.entityId)}`;
      hits.push({
        partyEntityId: party.entityId,
        matterId: party.matterId,
        chain,
        score: s,
        why: `${entityName} ${direction}, an adverse party on an open matter, through ${chain.length} ownership link${chain.length === 1 ? '' : 's'}.`,
      });
      continue;
    }

    // 3. Shares an ultimate owner — siblings in the same corporate group.
    const partyOwner = ultimateOwner(slice, party.entityId);
    if (
      ownOwner.ultimateOwner !== entityId &&
      ownOwner.ultimateOwner === partyOwner.ultimateOwner
    ) {
      const chain = [...ownOwner.path, ...partyOwner.path].map(toChainLink);
      const s = chainScore(chain) ?? 1;
      hits.push({
        partyEntityId: party.entityId,
        matterId: party.matterId,
        chain,
        score: s,
        why: `${entityName} and ${nameOf(slice, party.entityId)} share an ultimate parent (${nameOf(slice, ownOwner.ultimateOwner)}).`,
      });
      continue;
    }

    // 4. Name similarity, with no graph relationship to explain it.
    const similarity = nameScore(entityName, nameOf(slice, party.entityId));
    if (similarity >= NAME_MATCH_STRONG) {
      hits.push({
        partyEntityId: party.entityId,
        matterId: party.matterId,
        chain: [],
        // A name match is inference, however close. It cannot block on its own.
        score: AUTHORITY_SCORE.inferred,
        why: `Name closely matches adverse party ${nameOf(slice, party.entityId)} (similarity ${similarity.toFixed(2)}), with no ownership link established.`,
      });
    } else if (similarity >= NAME_MATCH_WEAK) {
      hits.push({
        partyEntityId: party.entityId,
        matterId: party.matterId,
        chain: [],
        score: AUTHORITY_SCORE.inferred,
        why: `Name resembles adverse party ${nameOf(slice, party.entityId)} (similarity ${similarity.toFixed(2)}). Investigation required to establish or exclude a relationship.`,
      });
    }
  }

  if (hits.length === 0) {
    return {
      status: 'clear',
      matchedPartyIds: [],
      matterIds: [],
      chain: [],
      reasoning: '',
      thin: false,
      thresholdVersion: THRESHOLD_VERSION,
    };
  }

  // The strongest hit decides the verdict; all hits are reported.
  const strongest = hits.reduce((a, b) => (b.score > a.score ? b : a));

  const status = strongest.score >= 3 ? 'hard' : 'possible';
  const thin = strongest.score <= 1;

  // Deduplicated: `hits` is one entry per (party x matter) pair, so a party that
  // is adverse on twenty matters would otherwise repeat its sentence twenty times.
  // The matter list already carries the count; the prose should not restate it.
  const reasoning = [
    ...new Set(hits.map((h) => h.why)),
    thin
      ? 'Evidence is thin: the weakest link in the chain rests on inference or low confidence. Not sufficient to block an engagement unaided.'
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    status,
    chainScore: strongest.score,
    matchedPartyIds: [...new Set(hits.map((h) => h.partyEntityId))],
    matterIds: [...new Set(hits.map((h) => h.matterId))],
    chain: strongest.chain,
    reasoning,
    thin,
    thresholdVersion: THRESHOLD_VERSION,
  };
}

function nameOf(slice: GraphSlice, id: EntityId): string {
  return slice.entities.get(id)?.legalName ?? id;
}

/** The rubric, printed in every memo so the arithmetic is checkable on paper. */
export const RUBRIC_TABLE = `
authority    registry 3 | published 2 | inferred 1
confidence   high     3 | medium    2 | low      1

link  = min(authority, confidence)
chain = min(link) across every link from client to adverse party
stale link -> -1 (floor 1)

chain >= 3 -> hard
chain  = 2 -> possible
chain <= 1 -> possible, flagged thin
`.trim();
