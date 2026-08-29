import { describe, expect, it } from 'vitest';
import {
  sliceAt,
  ultimateOwner,
  relatedEntities,
  familyTree,
  history,
  assertRelationship,
  conflictingParentClaims,
  visibleAt,
} from '../src/index.js';
import type { Entity, Relationship } from '../src/index.js';
import { entities, rel, relationshipsBefore, relationshipsAfter } from './fixtures.js';

const before = () => sliceAt({ at: '2026-08-23', lens: 'known', entities, relationships: relationshipsBefore() });
const after = () => sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships: relationshipsAfter() });

describe('bitemporal slicing (D4)', () => {
  it('the knowledge lens hides a fact asserted after the slice instant', () => {
    // The defensibility case: a reconstruction must not claim the firm knew
    // something it could not have known.
    const r = rel('e-topco', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29' });
    expect(visibleAt(r, '2026-08-25', 'known')).toBe(false);
    expect(visibleAt(r, '2026-08-29', 'known')).toBe(true);
  });

  it('the truth lens shows a fact that held at the instant even if learned later', () => {
    const r = rel('e-topco', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29' });
    expect(visibleAt(r, '2026-08-25', 'true')).toBe(true);
  });

  it('the two lenses genuinely disagree for the ADNOC acquisition', () => {
    const all = relationshipsAfter();
    const known = sliceAt({ at: '2026-08-26', lens: 'known', entities, relationships: all });
    const trueLens = sliceAt({ at: '2026-08-26', lens: 'true', entities, relationships: all });
    expect(ultimateOwner(known, 'e-topco').ultimateOwner).toBe('e-topco');
    expect(ultimateOwner(trueLens, 'e-topco').ultimateOwner).toBe('e-adnoc');
  });

  it('a retracted relationship leaves the knowledge lens from its retraction onward', () => {
    const r = rel('e-a', 'e-b', {
      validFrom: '2020-01-01',
      assertedAt: '2020-01-01',
      retractedAt: '2026-01-01',
    });
    expect(visibleAt(r, '2025-12-31', 'known')).toBe(true);
    expect(visibleAt(r, '2026-01-02', 'known')).toBe(false);
  });
});

describe('ultimateOwner', () => {
  it('returns the entity itself when it has no parent', () => {
    // Real: Navig8 Topco had no parent of any kind before 2026-08-24.
    expect(ultimateOwner(before(), 'e-topco').ultimateOwner).toBe('e-topco');
  });

  it('walks the full chain after the acquisition', () => {
    const owner = ultimateOwner(after(), 'e-topco');
    expect(owner.ultimateOwner).toBe('e-adnoc');
    expect(owner.path.map((r) => r.toEntityId)).toEqual(['e-headway', 'e-adnoc']);
  });

  it('reaches ADNOC from three levels down, which GLEIF never published', () => {
    // Integr8 -> Group Holdings -> Topco -> Headway -> ADNOC
    expect(ultimateOwner(after(), 'e-integr8').ultimateOwner).toBe('e-adnoc');
  });

  it('terminates on a cycle and returns the highest entity reached', () => {
    const cyclic = [
      rel('e-a', 'e-b', { validFrom: '2020-01-01', assertedAt: '2020-01-01' }),
      rel('e-b', 'e-c', { validFrom: '2020-01-01', assertedAt: '2020-01-01' }),
      rel('e-c', 'e-a', { validFrom: '2020-01-01', assertedAt: '2020-01-01' }),
    ];
    const slice = sliceAt({ at: '2026-01-01', lens: 'known', entities: [], relationships: cyclic });
    expect(() => ultimateOwner(slice, 'e-a')).not.toThrow();
    expect(ultimateOwner(slice, 'e-a').ultimateOwner).toBe('e-c');
  });

  it('prefers the registry claim when two sources disagree about the parent', () => {
    const conflicting = [
      rel('e-x', 'e-adnoc', { validFrom: '2026-01-01', assertedAt: '2026-01-01', authority: 'registry' }),
      rel('e-x', 'e-headway', { validFrom: '2026-01-01', assertedAt: '2026-01-01', authority: 'inferred' }),
    ];
    const slice = sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships: conflicting });
    expect(ultimateOwner(slice, 'e-x').ultimateOwner).toBe('e-adnoc');
  });

  it('excludes a disputed edge from traversal', () => {
    const disputed = [
      rel('e-topco', 'e-headway', { validFrom: '2026-08-24', assertedAt: '2026-08-29', disputed: true }),
      rel('e-headway', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29' }),
    ];
    const slice = sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships: disputed });
    expect(ultimateOwner(slice, 'e-topco').ultimateOwner).toBe('e-topco');
  });

  it('keeps a STALE edge in traversal — dropping it is what turns hard into clear (D10)', () => {
    const stale = [
      rel('e-topco', 'e-headway', { validFrom: '2026-08-24', assertedAt: '2026-08-29', stale: true }),
      rel('e-headway', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29', stale: true }),
    ];
    const slice = sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships: stale });
    expect(ultimateOwner(slice, 'e-topco').ultimateOwner).toBe('e-adnoc');
  });
});

describe('relatedEntities', () => {
  it('returns the full transitive group without recursing forever', () => {
    const related = relatedEntities(after(), 'e-topco');
    expect(new Set(related)).toEqual(
      new Set(['e-headway', 'e-adnoc', 'e-group', 'e-asset', 'e-integr8']),
    );
  });

  it('does not include the entity itself', () => {
    expect(relatedEntities(after(), 'e-topco')).not.toContain('e-topco');
  });

  it('returns an empty list for an isolated entity', () => {
    expect(relatedEntities(after(), 'e-marex-group')).toEqual([]);
  });
});

describe('familyTree', () => {
  it('roots at the ultimate owner regardless of which member is asked about', () => {
    expect(familyTree(after(), 'e-integr8').entityId).toBe('e-adnoc');
  });

  it('does not duplicate a node reached twice by diamond ownership', () => {
    // Both Marex UAE entities sit under the same parent — a real diamond.
    const diamond = [
      rel('e-marex-mena', 'e-marex-group', { validFrom: '2026-07-01', assertedAt: '2026-08-29' }),
      rel('e-marex-ad', 'e-marex-group', { validFrom: '2026-07-01', assertedAt: '2026-08-29' }),
      rel('e-marex-mena', 'e-marex-ad', { validFrom: '2026-07-01', assertedAt: '2026-08-29', authority: 'inferred' }),
    ];
    const slice = sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships: diamond });
    const tree = familyTree(slice, 'e-marex-mena');
    const ids: string[] = [];
    const walk = (n: typeof tree) => {
      if (!n.repeated) ids.push(n.entityId);
      n.children.forEach(walk);
    };
    walk(tree);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('renders a cyclic structure without hanging', () => {
    const cyclic = [
      rel('e-a', 'e-b', { validFrom: '2020-01-01', assertedAt: '2020-01-01' }),
      rel('e-b', 'e-a', { validFrom: '2020-01-01', assertedAt: '2020-01-01' }),
    ];
    const slice = sliceAt({ at: '2026-01-01', lens: 'known', entities: [], relationships: cyclic });
    expect(() => familyTree(slice, 'e-a')).not.toThrow();
  });
});

describe('assertRelationship — value idempotence (D3)', () => {
  const base = rel('e-topco', 'e-headway', { validFrom: '2026-08-24', assertedAt: '2026-08-29' });

  it('re-asserting an identical value is a no-op', () => {
    // This is what makes ~90% of GLEIF delta rows write nothing. Without it every
    // annual re-certification would look like a change.
    const same = { ...base, id: 'r-different-id', assertedAt: '2026-08-30' };
    const result = assertRelationship([base], same, { now: '2026-08-30' });
    expect(result.outcome).toBe('noop');
    expect(result.relationships).toHaveLength(1);
  });

  it('supersedes rather than deletes when the parent genuinely changes', () => {
    const moved = rel('e-topco', 'e-adnoc', { validFrom: '2026-09-01', assertedAt: '2026-09-02' });
    const result = assertRelationship([base], moved, { now: '2026-09-02' });
    expect(result.outcome).toBe('superseded');
    expect(result.relationships).toHaveLength(2);
    const prior = result.relationships.find((r) => r.id === base.id)!;
    expect(prior.retractedAt).toBe('2026-09-02');
    expect(prior.supersededBy).toBe(moved.id);
  });

  it('preserves the prior assertion rather than losing it', () => {
    const moved = rel('e-topco', 'e-adnoc', { validFrom: '2026-09-01', assertedAt: '2026-09-02' });
    const result = assertRelationship([base], moved, { now: '2026-09-02' });
    expect(result.relationships.some((r) => r.id === base.id)).toBe(true);
  });

  it('does not let a lower-authority claim overwrite a registry fact', () => {
    const inferred = rel('e-topco', 'e-marex-group', {
      validFrom: '2026-09-01',
      assertedAt: '2026-09-02',
      authority: 'inferred',
    });
    const result = assertRelationship([base], inferred, { now: '2026-09-02' });
    expect(result.outcome).toBe('inserted');
    const registryEdge = result.relationships.find((r) => r.id === base.id)!;
    expect(registryEdge.retractedAt).toBeUndefined();
  });

  it('accumulates non-singular relationships instead of superseding them', () => {
    const d1 = rel('e-topco', 'e-p1', { validFrom: '2020-01-01', assertedAt: '2020-01-01', kind: 'director' });
    const d2 = rel('e-topco', 'e-p2', { validFrom: '2020-01-01', assertedAt: '2020-01-01', kind: 'director' });
    const result = assertRelationship([d1], d2, { now: '2020-01-01' });
    expect(result.relationships).toHaveLength(2);
  });
});

describe('conflicting claims and history', () => {
  it('retains both parent claims side by side rather than picking silently', () => {
    const conflicting = [
      rel('e-x', 'e-adnoc', { validFrom: '2026-01-01', assertedAt: '2026-01-01', authority: 'registry' }),
      rel('e-x', 'e-headway', { validFrom: '2026-01-01', assertedAt: '2026-01-01', authority: 'inferred' }),
    ];
    const slice = sliceAt({ at: '2026-08-29', lens: 'known', entities, relationships: conflicting });
    expect(conflictingParentClaims(slice, 'e-x')).toHaveLength(2);
  });

  it('returns an empty timeline for an entity with no history rather than erroring', () => {
    expect(history(relationshipsAfter(), 'e-unknown')).toEqual([]);
  });

  it('orders the timeline chronologically', () => {
    const timeline = history(relationshipsAfter(), 'e-topco');
    const times = timeline.map((t) => t.at);
    expect([...times].sort()).toEqual(times);
  });

  it('keeps a human-sourced edge distinguishable from an agent-discovered one', () => {
    const human = { ...rel('e-a', 'e-b', { validFrom: '2026-01-01', assertedAt: '2026-01-01' }), discoveredBy: 'human' as const };
    const agent = { ...rel('e-c', 'e-d', { validFrom: '2026-01-01', assertedAt: '2026-01-01' }), discoveredBy: 'devin' as const };
    const slice = sliceAt({ at: '2026-08-29', lens: 'known', entities: [], relationships: [human, agent] });
    expect(slice.relationships.find((r) => r.id === human.id)!.discoveredBy).toBe('human');
    expect(slice.relationships.find((r) => r.id === agent.id)!.discoveredBy).toBe('devin');
  });
});

// Regression: the tree used to hang an entity in two places at once — under its
// published parent, and again under the group's head because the register also
// named that head as its ultimate parent. Both were marked correctly, but the
// second reads as a second company. Found while rendering the ADNOC group, where
// every subsidiary appeared twice.
describe('familyTree — published chain preferred over an ultimate claim', () => {
  const group: Entity[] = [
    { id: 'top', legalName: 'Top' },
    { id: 'mid', legalName: 'Mid' },
    { id: 'leaf', legalName: 'Leaf' },
  ];

  const rel = (
    id: string,
    from: string,
    to: string,
    kind: 'parent' | 'ultimate-parent',
  ): Relationship => ({
    id,
    fromEntityId: from,
    toEntityId: to,
    kind,
    sourceAuthority: 'registry',
    confidence: 'high',
    discoveredBy: 'registry',
    validFrom: '2020-01-01',
    assertedAt: '2020-01-01',
  });

  it('does not repeat a child that has a published parent of its own', () => {
    const slice = sliceAt({
      at: '2026-01-01',
      lens: 'known',
      entities: group,
      // Leaf sits under Mid, and the register ALSO names Top as leaf's ultimate.
      relationships: [
        rel('r1', 'mid', 'top', 'parent'),
        rel('r2', 'leaf', 'mid', 'parent'),
        rel('r3', 'leaf', 'top', 'ultimate-parent'),
      ],
    });

    const tree = familyTree(slice, 'leaf');
    expect(tree.entityId).toBe('top');
    expect(tree.children.map((c) => c.entityId)).toEqual(['mid']);
    expect(tree.children[0]!.children.map((c) => c.entityId)).toEqual(['leaf']);
  });

  it('still hangs a child from an ultimate claim when no direct parent is published', () => {
    const slice = sliceAt({
      at: '2026-01-01',
      lens: 'known',
      entities: group,
      // The 10.3% case: leaf has an ultimate parent and no direct parent at all.
      relationships: [rel('r1', 'mid', 'top', 'parent'), rel('r3', 'leaf', 'top', 'ultimate-parent')],
    });

    const tree = familyTree(slice, 'leaf');
    expect(tree.entityId).toBe('top');
    expect(tree.children.map((c) => c.entityId).sort()).toEqual(['leaf', 'mid']);
  });
});
