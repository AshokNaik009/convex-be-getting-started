/**
 * End-to-end proof against the REAL GLEIF files (D2).
 *
 * Seeds the graph from the world as it stood BEFORE 2026-08-24, replays the actual
 * ownership rows published on that date, and runs the full pipeline:
 *
 *   registry rows -> observations -> assert -> diff -> group -> re-check verdicts
 *
 * Nothing here is mocked. The only fictional input is the firm's matters.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  assertRelationship,
  check,
  diff,
  exposureWindowDays,
  groupIntoActions,
  parseRows,
  sliceAt,
  toRelationships,
  ultimateOwner,
} from '../src/index.js';
import type { Entity, Party, Relationship, RrRow } from '../src/index.js';

const DETECTED_AT = '2026-08-29';
const DELTA_PUBLISHED = '2026-08-24';

// --- The firm's book. Entities are real; matters are fictional. ---------------

const LEI_TO_ENTITY: Record<string, { id: string; name: string; country: string }> = {
  '5493009O1JMLWDLTIC26': { id: 'e-adnoc', name: 'Abu Dhabi National Oil Company', country: 'AE' },
  '254900FZ79QUE9KPHH53': { id: 'e-headway', name: 'Headway Ltd', country: 'BM' },
  '25490070NPSBZI4PCS52': { id: 'e-topco', name: 'Navig8 Topco Holdings Inc', country: 'MH' },
  '25490002A1H9KM6I8Q65': { id: 'e-group', name: 'Navig8 Group Holdings Inc', country: 'MH' },
  '254900PU83932K314L39': { id: 'e-asset', name: 'Navig8 Asset Management Holdings Inc', country: 'MH' },
};

const entities: Entity[] = Object.entries(LEI_TO_ENTITY).map(([lei, e]) => ({
  id: e.id,
  legalName: e.name,
  country: e.country,
  lei,
}));

/** Fictional. The firm acts for a claimant against ADNOC. */
const matters: Party[] = [{ matterId: 'M-2291', entityId: 'e-adnoc', role: 'adverse' }];

const CLIENTS = ['e-topco', 'e-group', 'e-asset'] as const;

// --- Read the real rows ------------------------------------------------------

const fixturePath = new URL('../test/fixtures/gleif-rows.json', import.meta.url);
const fixtures = JSON.parse(readFileSync(fixturePath, 'utf8')) as { adnocRows: RrRow[] };

const parseOpts = {
  fileUrl:
    'https://goldencopy.gleif.org/storage/golden-copy-files/2026/08/29/1269644/20260829-0000-gleif-goldencopy-rr-golden-copy.csv.zip',
  publishDate: '2026-08-29',
  hash: (s: string) => createHash('sha256').update(s).digest('hex'),
};

const observations = parseRows(fixtures.adnocRows, parseOpts);

const incoming = toRelationships(observations, {
  entityIdForLei: (lei) => LEI_TO_ENTITY[lei]?.id,
  assertedAt: DETECTED_AT,
  id: (o) => `gleif:${o.childLei}:${o.parentLei}:${o.validFrom}`,
});

// --- The graph as it stood before the acquisition -----------------------------

const priorGraph: Relationship[] = [
  {
    id: 'seed-asset-topco',
    fromEntityId: 'e-asset',
    toEntityId: 'e-topco',
    kind: 'parent',
    sourceAuthority: 'registry',
    confidence: 'high',
    discoveredBy: 'registry',
    validFrom: '2017-09-14',
    assertedAt: '2026-01-01',
  },
  {
    id: 'seed-group-topco',
    fromEntityId: 'e-group',
    toEntityId: 'e-topco',
    kind: 'parent',
    sourceAuthority: 'registry',
    confidence: 'high',
    discoveredBy: 'registry',
    validFrom: '2019-03-01',
    assertedAt: '2026-01-01',
  },
];

const line = (s = '') => console.log(s);
const rule = () => line('─'.repeat(74));

line();
line('  ADVERSE — replaying a real GLEIF ownership change');
line(`  delta published ${DELTA_PUBLISHED} · detected ${DETECTED_AT}`);
rule();

// --- Verdicts before ---------------------------------------------------------

const before = sliceAt({ at: '2026-08-23', lens: 'known', entities, relationships: priorGraph });

line();
line('  BEFORE — the firm\'s book as it stood on 2026-08-23');
for (const id of CLIENTS) {
  const verdict = check({
    entityId: id,
    entityName: entities.find((e) => e.id === id)!.legalName,
    candidates: matters,
    slice: before,
  });
  const owner = ultimateOwner(before, id).ultimateOwner;
  line(
    `    ${verdict.status.toUpperCase().padEnd(9)} ${entities.find((e) => e.id === id)!.legalName.padEnd(38)} ultimate owner: ${entities.find((e) => e.id === owner)?.legalName ?? '—'}`,
  );
}

// --- Ingest the delta --------------------------------------------------------

let store = [...priorGraph];
let inserted = 0;
let noop = 0;
let superseded = 0;

for (const rel of incoming) {
  const result = assertRelationship(store, rel, { now: DETECTED_AT });
  store = result.relationships;
  if (result.outcome === 'inserted') inserted++;
  else if (result.outcome === 'noop') noop++;
  else superseded++;
}

line();
line(`  INGEST — ${fixtures.adnocRows.length} registry rows read`);
line(`    ownership observations parsed : ${observations.length}`);
line(`    direct-parent edges offered   : ${incoming.length}`);
line(`    inserted / superseded / no-op : ${inserted} / ${superseded} / ${noop}`);

// Re-ingesting must write nothing. This is the alert-fatigue guard (D3).
let repeatNoops = 0;
for (const rel of incoming) {
  const result = assertRelationship(store, { ...rel, id: `${rel.id}:again` }, { now: '2026-08-30' });
  if (result.outcome === 'noop') repeatNoops++;
  store = result.relationships;
}
line(`    re-ingest of same delta       : ${repeatNoops}/${incoming.length} no-op (idempotent)`);

// --- Detect ------------------------------------------------------------------

const after = sliceAt({ at: DETECTED_AT, lens: 'known', entities, relationships: store });
const changes = diff(before, after, { detectedAt: DETECTED_AT });
const actions = groupIntoActions(changes);

line();
line('  DETECT');
line(`    material : ${changes.material}`);
line(`    changes  : ${changes.changes.length} (${changes.changes.filter((c) => c.materiality === 'material').length} material)`);
line(`    actions  : ${actions.length}`);

for (const action of actions) {
  const owner = entities.find((e) => e.id === action.newUltimateOwner)?.legalName;
  line();
  line(`    ▸ ONE ALERT — new ultimate owner: ${owner}`);
  line(`      occurred ${action.occurredAt} · detected ${DETECTED_AT} · exposure ${exposureWindowDays(action.changes[0]!)} days`);
  line(`      affected entities (${action.entityIds.length}):`);
  for (const id of action.entityIds) {
    const published = incoming.some((r) => r.fromEntityId === id);
    line(
      `        · ${(entities.find((e) => e.id === id)?.legalName ?? id).padEnd(38)} ${published ? 'published by GLEIF' : 'DERIVED — register said nothing'}`,
    );
  }
}

// --- Verdicts after ----------------------------------------------------------

line();
line('  AFTER — the same three clients, re-checked');
for (const id of CLIENTS) {
  const verdict = check({
    entityId: id,
    entityName: entities.find((e) => e.id === id)!.legalName,
    candidates: matters,
    slice: after,
  });
  const chain = verdict.chain
    .map((l) => entities.find((e) => e.id === l.toEntityId)?.legalName ?? l.toEntityId)
    .join(' → ');
  line(
    `    ${verdict.status.toUpperCase().padEnd(9)} ${entities.find((e) => e.id === id)!.legalName.padEnd(38)} score ${verdict.chainScore ?? '—'}  ${chain}`,
  );
}

// --- Evidence ----------------------------------------------------------------

const evidence = store.find((r) => r.evidence?.kind === 'registry')?.evidence;
if (evidence && evidence.kind === 'registry') {
  line();
  line('  EVIDENCE (D11) — registry citation, not a screenshot');
  line(`    file   : ${evidence.fileUrl.slice(0, 68)}…`);
  line(`    date   : ${evidence.publishDate}`);
  line(`    sha256 : ${evidence.recordHash.slice(0, 32)}…`);
  line(`    bytes  : ${JSON.stringify(evidence).length}`);
}

line();
rule();
line();
