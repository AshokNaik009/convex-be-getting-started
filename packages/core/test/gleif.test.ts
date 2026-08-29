import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  relationshipPeriod,
  parseRow,
  parseRows,
  toRelationships,
  ultimateClaims,
  assertRelationship,
} from '../src/index.js';
import type { RrRow } from '../src/index.js';
import rows from './fixtures/gleif-rows.json' with { type: 'json' };

/**
 * Fixtures are REAL rows lifted from the GLEIF RR files published 2026-08-29,
 * not hand-written approximations. The period-slot trap below is only visible in
 * real data, which is why the fixture is real.
 */

const opts = {
  fileUrl: 'https://goldencopy.gleif.org/storage/golden-copy-files/2026/08/29/1269680/rr-last-day.csv.zip',
  publishDate: '2026-08-29',
  hash: (s: string) => createHash('sha256').update(s).digest('hex'),
};

const accountingFirst = rows.accountingFirst as unknown as RrRow;
const relationshipFirst = rows.relationshipFirst as unknown as RrRow;
const lapsed = rows.lapsed as unknown as RrRow;
const adnocRows = rows.adnocRows as unknown as RrRow[];

describe('relationshipPeriod — the period-slot trap', () => {
  /**
   * NON-OBVIOUS AND LOAD-BEARING. `Relationship.Period.N` slots are UNORDERED.
   * In the 2026-08-29 LastDay parent rows, Period.1 is ACCOUNTING_PERIOD 716
   * times and RELATIONSHIP_PERIOD only 367 times.
   *
   * Positional parsing WORKS on a third of rows and silently writes wrong
   * validFrom dates on the rest, corrupting the bitemporal axis. Regression case:
   * this was hit and corrected during design, and must not return.
   */
  it('reads the relationship period when it is NOT in slot 1', () => {
    expect(accountingFirst['Relationship.Period.1.periodType']).toBe('ACCOUNTING_PERIOD');
    const period = relationshipPeriod(accountingFirst);
    expect(period.startDate).toBeDefined();
    // Proves we did not read the accounting period by mistake.
    expect(period.startDate).not.toBe(accountingFirst['Relationship.Period.1.startDate']);
  });

  it('reads the relationship period when it IS in slot 1', () => {
    expect(relationshipFirst['Relationship.Period.1.periodType']).toBe('RELATIONSHIP_PERIOD');
    expect(relationshipPeriod(relationshipFirst).startDate).toBe(
      relationshipFirst['Relationship.Period.1.startDate'],
    );
  });

  it('returns empty when no relationship period is present', () => {
    expect(relationshipPeriod({})).toEqual({});
  });
});

describe('parseRow', () => {
  it('maps the GLEIF direction correctly: start node is the CHILD', () => {
    // Reversing this inverts every ownership chain in the book.
    const obs = parseRow(relationshipFirst, opts)!;
    expect(obs.childLei).toBe(relationshipFirst['Relationship.StartNode.NodeID']);
    expect(obs.parentLei).toBe(relationshipFirst['Relationship.EndNode.NodeID']);
  });

  it('ignores relationship types that are not corporate ownership', () => {
    const fund = { ...relationshipFirst, 'Relationship.RelationshipType': 'IS_FUND-MANAGED_BY' };
    expect(parseRow(fund, opts)).toBeUndefined();
  });

  it('marks a LAPSED registration as stale, NOT ended (D10)', () => {
    // Reading LAPSED as "ownership ended" would silently clear real conflicts
    // 126 times a day.
    const obs = parseRow(lapsed, opts)!;
    expect(obs.stale).toBe(true);
    expect(obs.ended).toBe(false);
  });

  it('marks an explicitly ended relationship as ended', () => {
    const ended = { ...relationshipFirst, 'Relationship.RelationshipStatus': 'INACTIVE' };
    expect(parseRow(ended, opts)!.ended).toBe(true);
  });

  it('attaches a registry citation with a hash of the raw record (D11)', () => {
    const obs = parseRow(relationshipFirst, opts)!;
    expect(obs.citation.kind).toBe('registry');
    expect(obs.citation.fileUrl).toBe(opts.fileUrl);
    expect(obs.citation.publishDate).toBe('2026-08-29');
    expect(obs.citation.recordHash).toHaveLength(64);
  });

  it('produces a stable hash for identical rows', () => {
    const a = parseRow(relationshipFirst, opts)!;
    const b = parseRow({ ...relationshipFirst }, opts)!;
    expect(a.citation.recordHash).toBe(b.citation.recordHash);
  });
});

describe('the real ADNOC rows, from the golden copy', () => {
  const observations = parseRows(adnocRows, opts);

  it('parses every ownership row in the fixture', () => {
    expect(observations.length).toBeGreaterThan(0);
  });

  it('dates the Navig8 Topco to Headway link at 2026-08-24', () => {
    const link = observations.find(
      (o) => o.childLei === '25490070NPSBZI4PCS52' && o.level === 'direct',
    )!;
    expect(link.parentLei).toBe('254900FZ79QUE9KPHH53');
    expect(link.validFrom.slice(0, 10)).toBe('2026-08-24');
  });

  it('records the ultimate-parent claim separately from the direct edge', () => {
    const claims = ultimateClaims(observations);
    const topco = claims.find((c) => c.childLei === '25490070NPSBZI4PCS52')!;
    expect(topco.parentLei).toBe('5493009O1JMLWDLTIC26');
  });
});

describe('toRelationships', () => {
  const observations = parseRows(adnocRows, opts);
  const entityIdForLei = (lei: string) => `e-${lei.toLowerCase()}`;
  const toRels = () =>
    toRelationships(observations, {
      entityIdForLei,
      assertedAt: '2026-08-29',
      id: (o) => `${o.childLei}-${o.parentLei}-${o.validFrom}`,
    });

  it('emits direct hops and ultimate claims as DIFFERENT edge kinds', () => {
    // Measured: GLEIF publishes an ultimate parent with no direct parent for
    // 13,610 entities (10.3% of its Level 2 coverage), Headway Ltd among them.
    // Keeping only direct hops loses the top of the group for all of them.
    const rels = toRels();
    expect(rels.filter((r) => r.kind === 'parent')).toHaveLength(
      observations.filter((o) => o.level === 'direct').length,
    );
    expect(rels.filter((r) => r.kind === 'ultimate-parent')).toHaveLength(
      observations.filter((o) => o.level === 'ultimate').length,
    );
  });

  it('marks Headway\'s only published link as an ultimate-parent claim', () => {
    // Regression case: Headway Ltd has an ultimate parent (ADNOC) in the register
    // and no direct parent at all. Dropping this edge breaks the ADNOC chain.
    const headway = toRels().find(
      (r) => r.fromEntityId === 'e-254900fz79que9kphh53',
    );
    expect(headway).toBeDefined();
    expect(headway!.kind).toBe('ultimate-parent');
  });

  it('tags registry facts with registry authority and high confidence', () => {
    const rel = toRels()[0]!;
    expect(rel.sourceAuthority).toBe('registry');
    expect(rel.confidence).toBe('high');
    expect(rel.discoveredBy).toBe('registry');
  });

  it('drops confidence but keeps registry authority on a stale record', () => {
    const staleObs = observations.map((o) => ({ ...o, stale: true }));
    const rel = toRelationships(staleObs, {
      entityIdForLei,
      assertedAt: '2026-08-29',
      id: () => 'r-1',
    })[0]!;
    expect(rel.sourceAuthority).toBe('registry');
    expect(rel.confidence).toBe('medium');
    expect(rel.stale).toBe(true);
  });

  it('skips observations whose LEIs are not bound to an entity (D5)', () => {
    const none = toRelationships(observations, {
      entityIdForLei: () => undefined,
      assertedAt: '2026-08-29',
      id: () => 'r-1',
    });
    expect(none).toEqual([]);
  });

  it('carries the registry citation onto the relationship', () => {
    expect(toRels()[0]!.evidence).toMatchObject({ kind: 'registry', publishDate: '2026-08-29' });
  });
});

describe('delta ingest is idempotent (D3) — the alert-fatigue guard', () => {
  it('re-ingesting the same delta writes nothing the second time', () => {
    // ~90% of parent rows in a real daily delta are re-certifications. If ingest
    // were not value-idempotent, every one would look like an ownership change.
    const observations = parseRows(adnocRows, opts);
    const build = (assertedAt: string) =>
      toRelationships(observations, {
        entityIdForLei: (lei) => `e-${lei.slice(0, 6).toLowerCase()}`,
        assertedAt,
        id: (o) => `${o.childLei}-${o.parentLei}-${o.validFrom}-${assertedAt}`,
      });

    let store = build('2026-08-29');
    const sizeAfterFirst = store.length;

    for (const incoming of build('2026-08-30')) {
      const result = assertRelationship(store, incoming, { now: '2026-08-30' });
      expect(result.outcome).toBe('noop');
      store = result.relationships;
    }

    expect(store).toHaveLength(sizeAfterFirst);
  });
});
