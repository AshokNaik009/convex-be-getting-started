import { describe, expect, it } from 'vitest';
import { sliceAt, check, linkScore, chainScore, THRESHOLD_VERSION } from '../src/index.js';
import type { Party } from '../src/index.js';
import { entities, rel, relationshipsBefore, relationshipsAfter } from './fixtures.js';

const sliceOf = (relationships: ReturnType<typeof relationshipsBefore>) =>
  sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships });

/** The firm is acting AGAINST ADNOC on an open matter. Matters are fictional. */
const adnocAdverse: Party[] = [{ matterId: 'M-2291', entityId: 'e-adnoc', role: 'adverse' }];

describe('the flip — the product\'s core sentence', () => {
  it('is CLEAR before the acquisition, when Topco had no parent', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsBefore()),
    });
    expect(verdict.status).toBe('clear');
  });

  it('is HARD after it, on registry evidence end to end', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).toBe('hard');
    expect(verdict.chainScore).toBe(3);
    expect(verdict.matterIds).toEqual(['M-2291']);
    expect(verdict.chain).toHaveLength(2);
  });

  it('catches an entity three levels below the acquired company', () => {
    const verdict = check({
      entityId: 'e-integr8',
      entityName: 'Integr8 Fuels Holding Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).toBe('hard');
  });

  it('names the matter and the adverse party in its reasoning', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.reasoning).toContain('Abu Dhabi National Oil Company');
    expect(verdict.matchedPartyIds).toContain('e-adnoc');
  });
});

describe('the rubric (D12) — reproducible on paper', () => {
  it.each([
    ['registry + high', 'registry', 'high', false, 3],
    ['registry + medium', 'registry', 'medium', false, 2],
    ['registry + low', 'registry', 'low', false, 1],
    ['published + high', 'published', 'high', false, 2],
    ['inferred + high', 'inferred', 'high', false, 1],
    ['stale registry + high', 'registry', 'high', true, 2],
    ['stale inferred + low floors at 1', 'inferred', 'low', true, 1],
  ] as const)('%s scores %i', (_label, authority, confidence, stale, expected) => {
    expect(linkScore(authority, confidence, stale)).toBe(expected);
  });

  it('the chain scores as its weakest link', () => {
    expect(
      chainScore([
        { score: 3 } as never,
        { score: 1 } as never,
        { score: 2 } as never,
      ]),
    ).toBe(1);
  });

  it('records the threshold version on every verdict', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.thresholdVersion).toBe(THRESHOLD_VERSION);
  });
});

describe('an agent may raise an alarm but never block an engagement alone', () => {
  it('one inferred link anywhere in the chain caps the verdict at POSSIBLE', () => {
    const mixed = [
      rel('e-topco', 'e-headway', { validFrom: '2026-08-24', assertedAt: '2026-08-29' }),
      rel('e-headway', 'e-adnoc', {
        validFrom: '2026-08-24',
        assertedAt: '2026-08-29',
        authority: 'inferred',
        confidence: 'high',
      }),
    ];
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(mixed),
    });
    expect(verdict.status).toBe('possible');
    expect(verdict.chainScore).toBe(1);
    expect(verdict.thin).toBe(true);
  });

  it('the same chain at registry authority yields HARD', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).toBe('hard');
  });

  it('a name match alone never produces HARD', () => {
    const verdict = check({
      entityId: 'e-lookalike',
      entityName: 'Abu Dhabi National Oil Company',
      candidates: adnocAdverse,
      slice: sliceOf([]),
    });
    expect(verdict.status).toBe('possible');
    expect(verdict.thin).toBe(true);
  });

  it('a stale registry chain drops out of HARD but stays POSSIBLE (D10)', () => {
    const stale = relationshipsAfter().map((r) => ({ ...r, stale: true }));
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(stale),
    });
    // Critically: NOT clear. A lapsed filing must never clear a live conflict.
    expect(verdict.status).toBe('possible');
    expect(verdict.matchedPartyIds).toContain('e-adnoc');
  });
});

describe('verdict vocabulary and edge cases', () => {
  it('returns clear when there are no candidates at all', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: [],
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).toBe('clear');
    expect(verdict.matchedPartyIds).toEqual([]);
  });

  it('ignores non-adverse parties', () => {
    const clientOnly: Party[] = [{ matterId: 'M-1', entityId: 'e-adnoc', role: 'client' }];
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: clientOnly,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).toBe('clear');
  });

  it('flags the prospective client that is itself an adverse party', () => {
    const verdict = check({
      entityId: 'e-adnoc',
      entityName: 'Abu Dhabi National Oil Company',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).toBe('hard');
  });

  it('catches siblings that share an ultimate parent', () => {
    const siblingAdverse: Party[] = [{ matterId: 'M-77', entityId: 'e-asset', role: 'adverse' }];
    const verdict = check({
      entityId: 'e-integr8',
      entityName: 'Integr8 Fuels Holding Inc',
      candidates: siblingAdverse,
      slice: sliceOf(relationshipsAfter()),
    });
    expect(verdict.status).not.toBe('clear');
    expect(verdict.matchedPartyIds).toContain('e-asset');
  });

  it('does not re-raise a match an analyst already cleared (story 52)', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsAfter()),
      clearedPartyIds: ['e-adnoc'],
    });
    expect(verdict.status).toBe('clear');
  });

  it('excludes a disputed edge, so a wrong edge stops producing bad verdicts (D14)', () => {
    const disputed = relationshipsAfter().map((r) =>
      r.fromEntityId === 'e-headway' ? { ...r, disputed: true } : r,
    );
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(disputed),
    });
    expect(verdict.status).toBe('clear');
  });

  it('every non-clear verdict carries non-empty reasoning', () => {
    for (const relationships of [relationshipsAfter(), []]) {
      const verdict = check({
        entityId: 'e-adnoc',
        entityName: 'Abu Dhabi National Oil Company',
        candidates: adnocAdverse,
        slice: sliceOf(relationships),
      });
      if (verdict.status !== 'clear') {
        expect(verdict.reasoning.length).toBeGreaterThan(0);
      }
    }
  });

  it('a clear verdict has empty reasoning and no chain', () => {
    const verdict = check({
      entityId: 'e-topco',
      entityName: 'Navig8 Topco Holdings Inc',
      candidates: adnocAdverse,
      slice: sliceOf(relationshipsBefore()),
    });
    expect(verdict.reasoning).toBe('');
    expect(verdict.chain).toEqual([]);
  });
});
