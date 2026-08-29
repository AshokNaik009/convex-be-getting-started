import { describe, expect, it } from 'vitest';
import { sliceAt, diff, classify, groupIntoActions, exposureWindowDays } from '../src/index.js';
import { entities, rel, relationshipsBefore, relationshipsAfter } from './fixtures.js';

const DETECTED = '2026-08-29';

const sliceOf = (relationships: ReturnType<typeof relationshipsBefore>, at = DETECTED) =>
  sliceAt({ at, lens: 'known', entities, relationships });

describe('the ADNOC acquisition — the real case, 2026-08-24', () => {
  const before = sliceOf(relationshipsBefore());
  const after = sliceOf(relationshipsAfter());
  const set = diff(before, after, { detectedAt: DETECTED });

  it('detects that Topco gained an ultimate parent where it had none', () => {
    const change = set.changes.find(
      (c) => c.entityId === 'e-topco' && c.kind === 'ultimate-parent-gained',
    );
    expect(change).toBeDefined();
    expect(change!.after).toBe('e-adnoc');
    expect(change!.materiality).toBe('material');
  });

  it('detects the subtree GLEIF never published a row about (D6)', () => {
    // GLEIF published exactly TWO rows, about Topco and Headway. These three
    // entities changed ultimate owner without the register saying so. Diffing
    // published edges misses them — the failure in the PRD's first paragraph.
    //
    // They register as CHANGED rather than GAINED: each already had an ultimate
    // owner (Topco, which sat at the top of its own group), and that owner moved.
    for (const id of ['e-group', 'e-asset', 'e-integr8']) {
      const change = set.changes.find(
        (c) => c.entityId === id && c.kind === 'ultimate-parent-changed',
      );
      expect(change, `expected ${id} to be detected`).toBeDefined();
      expect(change!.before).toBe('e-topco');
      expect(change!.after).toBe('e-adnoc');
    }
  });

  it('records occurredAt from the register, separately from detectedAt', () => {
    const change = set.changes.find((c) => c.entityId === 'e-topco' && c.kind === 'ultimate-parent-gained')!;
    expect(change.occurredAt).toBe('2026-08-24');
    expect(change.detectedAt).toBe('2026-08-29');
  });

  it('reports the exposure window as a real number of days', () => {
    const change = set.changes.find((c) => c.entityId === 'e-topco' && c.kind === 'ultimate-parent-gained')!;
    expect(exposureWindowDays(change)).toBe(5);
  });

  it('groups the whole blast radius into ONE corporate action, not one alert per entity', () => {
    const actions = groupIntoActions(set);
    expect(actions).toHaveLength(1);
    expect(actions[0]!.newUltimateOwner).toBe('e-adnoc');
    // Five entities moved under ADNOC on one date: Topco and Headway, which the
    // register published, plus the three beneath Topco, which it did not.
    expect(new Set(actions[0]!.entityIds)).toEqual(
      new Set(['e-topco', 'e-headway', 'e-group', 'e-asset', 'e-integr8']),
    );
    expect(actions[0]!.occurredAt).toBe('2026-08-24');
  });
});

/**
 * The false-positive suite. These matter MORE than the true-positive cases: an
 * over-firing detector trains analysts to ignore alerts, which fails silently and
 * is unrecoverable. The product looks alive while delivering nothing.
 */
describe('silence — the cases that must NOT fire', () => {
  it('identical slices produce an empty change set', () => {
    const set = diff(sliceOf(relationshipsBefore()), sliceOf(relationshipsBefore()), {
      detectedAt: DETECTED,
    });
    expect(set.changes).toEqual([]);
    expect(set.material).toBe(false);
  });

  it('a GLEIF re-certification of an unchanged parent is silent', () => {
    // ~90% of parent rows in a real daily delta are exactly this.
    const base = relationshipsBefore();
    const recertified = base.map((r) => ({ ...r, id: `${r.id}-recert`, assertedAt: '2026-08-29' }));
    const set = diff(sliceOf(base), sliceOf(recertified), { detectedAt: DETECTED });
    expect(set.material).toBe(false);
  });

  it('an address change is immaterial', () => {
    expect(classify('address-changed')).toBe('immaterial');
  });

  it('a director rotation is immaterial', () => {
    expect(classify('director-rotation')).toBe('immaterial');
  });

  it('a legal-name change the Resolver canonicalises to the same entity is immaterial', () => {
    const base = relationshipsBefore();
    const renamed = entities.map((e) =>
      e.id === 'e-topco' ? { ...e, legalName: 'Navig8 Topco Holdings Limited' } : e,
    );
    const set = diff(
      sliceAt({ at: DETECTED, lens: 'known', entities, relationships: base }),
      sliceAt({ at: DETECTED, lens: 'known', entities: renamed, relationships: base }),
      { detectedAt: DETECTED },
    );
    expect(set.material).toBe(false);
    expect(set.changes.every((c) => c.materiality === 'immaterial')).toBe(true);
  });

  it('confidence moving on an otherwise unchanged edge is immaterial', () => {
    const base = relationshipsBefore();
    const nudged = base.map((r) => ({ ...r, confidence: 'medium' as const }));
    const set = diff(sliceOf(base), sliceOf(nudged), { detectedAt: DETECTED });
    expect(set.material).toBe(false);
  });

  it('an edge going stale is recorded but not material (D10)', () => {
    const base = relationshipsBefore();
    const stale = base.map((r) => ({ ...r, stale: true }));
    const set = diff(sliceOf(base), sliceOf(stale), { detectedAt: DETECTED });
    expect(set.material).toBe(false);
    expect(set.changes.some((c) => c.kind === 'went-stale')).toBe(true);
  });

  it('a relationship superseded and re-asserted with the same value produces no material change', () => {
    const base = relationshipsBefore();
    const churned = [
      ...base.map((r) => ({ ...r, retractedAt: '2026-08-28' })),
      ...base.map((r) => ({ ...r, id: `${r.id}-new`, assertedAt: '2026-08-28' })),
    ];
    const set = diff(sliceOf(base), sliceOf(churned), { detectedAt: DETECTED });
    expect(set.material).toBe(false);
  });
});

describe('materiality classification', () => {
  const material = [
    'ultimate-parent-gained',
    'ultimate-parent-changed',
    'ultimate-parent-lost',
    'immediate-parent-gained',
    'immediate-parent-changed',
    'immediate-parent-lost',
    'controlling-shareholder-added',
  ] as const;

  it.each(material)('%s is material', (kind) => {
    expect(classify(kind)).toBe('material');
  });

  const immaterial = ['director-rotation', 'name-changed', 'address-changed', 'confidence-changed', 'went-stale'] as const;

  it.each(immaterial)('%s is immaterial', (kind) => {
    expect(classify(kind)).toBe('immaterial');
  });
});

describe('ordering and edge cases', () => {
  it('orders changes by when they occurred, not by ingest order', () => {
    const before = relationshipsBefore();
    const after = [
      ...before,
      rel('e-marex-mena', 'e-marex-group', { validFrom: '2026-07-01', assertedAt: '2026-08-29' }),
      rel('e-topco', 'e-headway', { validFrom: '2026-08-24', assertedAt: '2026-08-29' }),
      rel('e-headway', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29' }),
    ];
    const set = diff(sliceOf(before), sliceOf(after), { detectedAt: DETECTED });
    const dated = set.changes.filter((c) => c.occurredAt).map((c) => c.occurredAt!);
    expect([...dated].sort()).toEqual(dated);
  });

  it('detects an ultimate parent CHANGING, not just appearing', () => {
    const before = [rel('e-topco', 'e-marex-group', { validFrom: '2020-01-01', assertedAt: '2020-01-01' })];
    const after = [rel('e-topco', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29' })];
    const set = diff(sliceOf(before), sliceOf(after), { detectedAt: DETECTED });
    const change = set.changes.find((c) => c.kind === 'ultimate-parent-changed');
    expect(change).toBeDefined();
    expect(change!.before).toBe('e-marex-group');
    expect(change!.after).toBe('e-adnoc');
  });

  it('detects an ultimate parent being lost', () => {
    const before = [rel('e-topco', 'e-adnoc', { validFrom: '2020-01-01', assertedAt: '2020-01-01' })];
    const set = diff(sliceOf(before), sliceOf([]), { detectedAt: DETECTED });
    expect(set.changes.some((c) => c.kind === 'ultimate-parent-lost')).toBe(true);
    expect(set.material).toBe(true);
  });

  it('restricts the diff to the entities asked about', () => {
    const set = diff(sliceOf(relationshipsBefore()), sliceOf(relationshipsAfter()), {
      detectedAt: DETECTED,
      entityIds: ['e-topco'],
    });
    expect(new Set(set.changes.map((c) => c.entityId))).toEqual(new Set(['e-topco']));
  });

  it('every material change carries non-empty reasoning', () => {
    const set = diff(sliceOf(relationshipsBefore()), sliceOf(relationshipsAfter()), {
      detectedAt: DETECTED,
    });
    for (const change of set.changes.filter((c) => c.materiality === 'material')) {
      expect(change.reason.length).toBeGreaterThan(0);
    }
  });
});
