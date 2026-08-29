/**
 * Fixtures drawn from REAL GLEIF data, verified 2026-08-29.
 *
 * Using the real structure rather than an invented one matters: the ADNOC/Navig8
 * case is a staged multi-level restructure with a genuine "no parent at all"
 * starting state, which is harder than anything we would have thought to write.
 */

import type { Entity, Instant, Relationship, SourceAuthority, Confidence } from '../src/types.js';

export const LEI = {
  adnoc: '5493009O1JMLWDLTIC26',
  headway: '254900FZ79QUE9KPHH53',
  topco: '25490070NPSBZI4PCS52',
  groupHoldings: '25490002A1H9KM6I8Q65',
  assetMgmt: '254900PU83932K314L39',
  integr8: '254900LDPXBOIIZD1G32',
} as const;

export const entities: Entity[] = [
  { id: 'e-adnoc', legalName: 'Abu Dhabi National Oil Company', country: 'AE', lei: LEI.adnoc },
  { id: 'e-headway', legalName: 'Headway Ltd', country: 'BM', lei: LEI.headway },
  { id: 'e-topco', legalName: 'Navig8 Topco Holdings Inc', country: 'MH', lei: LEI.topco },
  { id: 'e-group', legalName: 'Navig8 Group Holdings Inc', country: 'MH', lei: LEI.groupHoldings },
  { id: 'e-asset', legalName: 'Navig8 Asset Management Holdings Inc', country: 'MH', lei: LEI.assetMgmt },
  { id: 'e-integr8', legalName: 'Integr8 Fuels Holding Inc', country: 'MH', lei: LEI.integr8 },
  { id: 'e-marex-mena', legalName: 'MAREX MENA LIMITED', country: 'AE' },
  { id: 'e-marex-ad', legalName: 'MAREX CAPITAL (AD) LIMITED', country: 'AE' },
  { id: 'e-marex-group', legalName: 'Marex Group Limited', country: 'BM' },
];

let seq = 0;
export function rel(
  from: string,
  to: string,
  opts: {
    validFrom: Instant;
    assertedAt: Instant;
    authority?: SourceAuthority;
    confidence?: Confidence;
    stale?: boolean;
    disputed?: boolean;
    retractedAt?: Instant;
    validTo?: Instant;
    kind?: Relationship['kind'];
  },
): Relationship {
  return {
    id: `r-${++seq}`,
    fromEntityId: from,
    toEntityId: to,
    kind: opts.kind ?? 'parent',
    sourceAuthority: opts.authority ?? 'registry',
    confidence: opts.confidence ?? 'high',
    discoveredBy: 'registry',
    validFrom: opts.validFrom,
    validTo: opts.validTo,
    assertedAt: opts.assertedAt,
    retractedAt: opts.retractedAt,
    stale: opts.stale,
    disputed: opts.disputed,
  };
}

/**
 * The world BEFORE 2026-08-24.
 *
 * Navig8 Topco had NO parent of any kind. It sat at the top of its own group.
 * A firm onboarding Topco here runs a correct check and gets `clear`.
 */
export function relationshipsBefore(): Relationship[] {
  seq = 0;
  return [
    rel('e-asset', 'e-topco', { validFrom: '2017-09-14', assertedAt: '2026-01-01' }),
    rel('e-group', 'e-topco', { validFrom: '2019-03-01', assertedAt: '2026-01-01' }),
    rel('e-integr8', 'e-group', { validFrom: '2020-05-01', assertedAt: '2026-01-01' }),
  ];
}

/**
 * The world AFTER the 2026-08-24 delta.
 *
 * GLEIF published exactly TWO new rows: Topco gained a direct parent (Headway) and
 * an ultimate parent (ADNOC). Nothing was published about Topco's subtree — yet
 * Asset Mgmt, Group Holdings and Integr8 all changed ultimate owner. That is the
 * case D6 exists to catch.
 */
export function relationshipsAfter(): Relationship[] {
  return [
    ...relationshipsBefore(),
    rel('e-topco', 'e-headway', { validFrom: '2026-08-24', assertedAt: '2026-08-29' }),
    rel('e-headway', 'e-adnoc', { validFrom: '2026-08-24', assertedAt: '2026-08-29' }),
  ];
}
