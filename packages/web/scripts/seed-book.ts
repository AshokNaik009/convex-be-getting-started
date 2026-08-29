/**
 * Seed book generator (D13).
 *
 * Builds the demo firm's book from the REAL GLEIF relationship golden copy.
 * Entities, ownership chains, dates and citations are real. The firm, its
 * matters, its partners and the roles it assigns are fictional and labelled so.
 *
 * The load-bearing rule: **roles are assigned blind**. Parties are drawn from the
 * book at random and never checked for collisions, so any conflict the first scan
 * surfaces is a property of real ownership data, not something planted here. If
 * this script ever starts choosing parties that collide, the onboarding report
 * becomes theatre and story 114 is unprovable.
 *
 * Run:  npx vite-node packages/web/scripts/seed-book.ts
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseRows, toRelationships } from '../../core/src/index.js';
import type { Entity, Matter, Party, Relationship, RrRow } from '../../core/src/index.js';
import { readCsv } from './lib/csv.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const GOLDEN = `${ROOT}data/gleif/20260829-0000-gleif-goldencopy-rr-golden-copy.csv`;
const NAME_CACHE = `${ROOT}data/gleif/book-names.json`;
const OUT = `${ROOT}packages/web/src/data/book.json`;

/** Publisher-hosted, immutable, independently re-fetchable by a regulator (D11). */
const FILE_URL =
  'https://goldencopy.gleif.org/storage/golden-copy-files/2026/08/29/1269644/20260829-0000-gleif-goldencopy-rr-golden-copy.csv.zip';
const PUBLISH_DATE = '2026-08-29';

/**
 * The world before the recent corporate actions. Everything whose ownership began
 * on or after this date is held back and replayed as the delta, which is how a
 * monitoring product is demonstrated without waiting for elapsed time (D2).
 *
 * The window opens on 1 July rather than 24 August so it spans both documented
 * actions: ADNOC/Navig8 on 2026-08-24 and the Marex restructure on 2026-07-01.
 */
const CUTOFF = '2026-07-01';
const BASELINE_ASSERTED = '2026-01-01';
const DETECTED_AT = '2026-08-29';

const DIRECT = 'IS_DIRECTLY_CONSOLIDATED_BY';
const ULTIMATE = 'IS_ULTIMATELY_CONSOLIDATED_BY';

/** Real groups named in DECISIONS.md D2, carried in by LEI so they cannot drop out. */
const ANCHORS = {
  adnoc: '5493009O1JMLWDLTIC26',
  investcorp: '213800A4MPQ69BJNWI51',
  marexMena: '213800IMF4KCA5TUVM88',
  marexCapitalAd: '213800TZOFHTZTVVYX79',
};

const GULF = new Set(['AE', 'SA', 'BH', 'QA', 'KW', 'OM']);
/**
 * Book size and firm size are a measured pair, not preferences.
 *
 * With E entities and M matters drawn blind, the number of entities landing on
 * both sides of the book goes as M^2/E. At 202 entities and 400 matters that is
 * every entity, and the first scan returned 382 hard out of 400 — a system that
 * flags everything, which is the alert-fatigue failure PRD.md names as the
 * primary product risk. A firm's book is larger than its matter count, so the
 * book leads and the firm follows.
 */
const TARGET_ENTITIES = 1200;
const MATTER_COUNT = 120;

const log = (...a: unknown[]) => console.log(...a);

// ---------------------------------------------------------------------------
// Pass 1 — a compact ownership index over the whole register.
// ---------------------------------------------------------------------------

interface Edge { child: string; parent: string; direct: boolean }

async function buildIndex() {
  const edges: Edge[] = [];
  let records = 0;
  for await (const { row } of readCsv(GOLDEN)) {
    records++;
    const type = row['Relationship.RelationshipType'];
    if (type !== DIRECT && type !== ULTIMATE) continue;
    if (row['Relationship.RelationshipStatus'] !== 'ACTIVE') continue;
    edges.push({
      child: row['Relationship.StartNode.NodeID']!,
      parent: row['Relationship.EndNode.NodeID']!,
      direct: type === DIRECT,
    });
  }

  const directParents = new Map<string, string[]>();
  const ultimateParents = new Map<string, string[]>();
  const kids = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => {
    const cur = m.get(k);
    if (cur) cur.push(v); else m.set(k, [v]);
  };
  for (const e of edges) {
    push(e.direct ? directParents : ultimateParents, e.child, e.parent);
    push(kids, e.parent, e.child);
  }
  log(`  register        : ${records.toLocaleString()} records, ${edges.length.toLocaleString()} active ownership edges`);

  /**
   * Register-wide coverage, measured rather than sampled.
   *
   * This has to be computed over the whole file, not over the book: the book is
   * drawn FROM entities that have ownership edges, so its own coverage is 100%
   * by construction and says nothing. The real number is the product's largest
   * open question — what watches the entities no register describes.
   */
  const withParent = new Set<string>([...directParents.keys(), ...ultimateParents.keys()]);
  return { directParents, ultimateParents, kids, records, withParent: withParent.size };
}

// ---------------------------------------------------------------------------
// Selection — real groups, chosen for structure, never for outcome.
// ---------------------------------------------------------------------------

type Index = Awaited<ReturnType<typeof buildIndex>>;

/** Walk to the top of a group. Direct hops preferred; ultimate claims bridge gaps. */
function rootOf(ix: Index, lei: string): string {
  const seen = new Set([lei]);
  let cur = lei;
  for (;;) {
    const parents = ix.directParents.get(cur) ?? ix.ultimateParents.get(cur) ?? [];
    const next = parents.find((p) => !seen.has(p));
    if (!next) return cur;
    seen.add(next);
    cur = next;
  }
}

/**
 * Up to `cap` entities below a root, breadth-first.
 *
 * The bound is checked on every insertion, not once per level. Checking per level
 * lets a root with three hundred direct children blow a cap of sixteen on its
 * first hop, which is how a 200-entity book became a 552-entity one.
 */
function groupOf(ix: Index, root: string, cap: number): Set<string> {
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length && seen.size < cap) {
    const cur = queue.shift()!;
    for (const child of ix.kids.get(cur) ?? []) {
      if (seen.size >= cap) break;
      if (!seen.has(child)) { seen.add(child); queue.push(child); }
    }
  }
  return seen;
}

function selectBook(ix: Index, gulfLeis: Set<string>) {
  const chosen = new Set<string>();
  const groups: { root: string; members: string[]; gulf: number }[] = [];

  /**
   * Take up to `cap` entities from one real group.
   *
   * The cap is what makes the book resemble a firm's client list rather than a
   * register dump. An uncapped pass produced 203 entities inside 7 groups, so two
   * parties drawn at random shared an ultimate parent roughly a seventh of the
   * time and the first scan returned 48 hard out of 63 — noise, not a finding.
   * A firm's two hundred companies sit in something closer to a hundred groups.
   */
  const take = (root: string, cap: number) => {
    if (groups.some((g) => g.root === root)) return;
    const members = [...groupOf(ix, root, cap)];
    if (members.length < 2) return;
    groups.push({ root, members, gulf: members.filter((m) => gulfLeis.has(m)).length });
    for (const m of members) chosen.add(m);
  };

  // Anchors first, wide enough to carry their documented structure: the ADNOC
  // group must retain the whole Navig8 subtree, because that subtree IS the
  // blast radius the delta is supposed to reveal.
  take(rootOf(ix, ANCHORS.adnoc), 16);
  take(rootOf(ix, ANCHORS.marexMena), 14);
  take(rootOf(ix, ANCHORS.investcorp), 10);
  log(`  anchor groups   : ${groups.length} groups, ${chosen.size} entities`);

  // Then the long tail: many small real groups, Gulf-dense first.
  const candidates = new Map<string, number>();
  for (const lei of gulfLeis) {
    if (!ix.directParents.has(lei) && !ix.ultimateParents.has(lei)) continue;
    const root = rootOf(ix, lei);
    candidates.set(root, (candidates.get(root) ?? 0) + 1);
  }
  const ranked = [...candidates.entries()]
    .filter(([root]) => !groups.some((g) => g.root === root))
    .sort((a, b) => b[1] - a[1]);

  for (const [root] of ranked) {
    if (chosen.size >= TARGET_ENTITIES) break;
    take(root, 4);
  }
  log(`  book            : ${groups.length} real groups, ${chosen.size} entities`);
  return { chosen, groups };
}

// ---------------------------------------------------------------------------
// Pass 2 — the raw rows for the chosen entities, which become the citations.
// ---------------------------------------------------------------------------

async function collectRows(chosen: Set<string>): Promise<RrRow[]> {
  const rows: RrRow[] = [];
  for await (const { row } of readCsv(GOLDEN)) {
    const type = row['Relationship.RelationshipType'];
    if (type !== DIRECT && type !== ULTIMATE) continue;
    if (row['Relationship.RelationshipStatus'] !== 'ACTIVE') continue;
    const child = row['Relationship.StartNode.NodeID']!;
    const parent = row['Relationship.EndNode.NodeID']!;
    if (!chosen.has(child) || !chosen.has(parent)) continue;
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Names — the RR file carries LEIs only, so legal names come from the LEI API.
// ---------------------------------------------------------------------------

interface LeiRecord { name: string; country: string; juris: string | null; city: string | null }

/** Total LEI records in issue, read from the API's own pagination count. */
async function totalLeiRecords(): Promise<number> {
  const res = await fetch('https://api.gleif.org/api/v1/lei-records?page%5Bsize%5D=1', {
    headers: { accept: 'application/vnd.api+json' },
  });
  if (!res.ok) throw new Error(`GLEIF LEI API ${res.status}`);
  const body = (await res.json()) as { meta: { pagination: { total: number } } };
  return body.meta.pagination.total;
}

async function fetchNames(leis: string[]): Promise<Record<string, LeiRecord>> {
  const cache: Record<string, LeiRecord> = existsSync(NAME_CACHE)
    ? JSON.parse(readFileSync(NAME_CACHE, 'utf8'))
    : {};
  const missing = leis.filter((l) => !cache[l]);
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const url = `https://api.gleif.org/api/v1/lei-records?filter%5Blei%5D=${batch.join(',')}&page%5Bsize%5D=50`;
    const res = await fetch(url, { headers: { accept: 'application/vnd.api+json' } });
    if (!res.ok) throw new Error(`GLEIF LEI API ${res.status}`);
    const body = (await res.json()) as { data: { attributes: any }[] };
    for (const rec of body.data) {
      const a = rec.attributes;
      cache[a.lei] = {
        name: a.entity.legalName.name,
        country: a.entity.legalAddress.country,
        juris: a.entity.jurisdiction ?? null,
        city: a.entity.legalAddress.city ?? null,
      };
    }
  }
  writeFileSync(NAME_CACHE, JSON.stringify(cache, null, 0));
  return cache;
}

// ---------------------------------------------------------------------------
// The fictional firm.
// ---------------------------------------------------------------------------

/** Seeded PRNG so the book is identical on every run and the demo is reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PARTNERS = [
  'A. Haddad', 'R. Okonjo', 'M. Lindqvist', 'S. Bhattacharya', 'J. Moreau',
  'K. Almeida', 'T. Ishikawa', 'D. Farrell', 'N. Zaydan', 'P. Whitcombe',
];
const MATTER_KINDS = [
  'Arbitration', 'Share purchase', 'Regulatory investigation', 'Joint venture',
  'Financing', 'Restructuring', 'Commercial dispute', 'Asset disposal',
  'Licensing dispute', 'Enforcement proceedings',
];

interface Book {
  entities: Entity[];
  /** Asserted before the cutoff — the book as it stood on 2026-08-23. */
  baseline: Relationship[];
  /** Ownership that began on or after the cutoff. Replayed in the UI as the delta. */
  delta: Relationship[];
  matters: Matter[];
  parties: Party[];
  meta: Record<string, unknown>;
}

function buildFirm(entityIds: string[], rand: () => number) {
  const matters: Matter[] = [];
  const parties: Party[] = [];
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)]!;

  // PRD.md:23 sizes a real firm at ~400 open matters. Drawn uniformly over the
  // book. NEVER checked for collisions — see this file's header.
  const count = MATTER_COUNT;
  for (let i = 0; i < count; i++) {
    const id = `M-${2100 + i * 3}`;
    const openedMonth = 1 + Math.floor(rand() * 7);
    matters.push({
      id,
      ref: id,
      name: `${pick(MATTER_KINDS)} — ${id}`,
      leadPartner: pick(PARTNERS),
      openedAt: `2026-${String(openedMonth).padStart(2, '0')}-${String(1 + Math.floor(rand() * 27)).padStart(2, '0')}`,
    });
    const client = pick(entityIds);
    const adverse = pick(entityIds);
    parties.push({ matterId: id, entityId: client, role: 'client' });
    parties.push({ matterId: id, entityId: adverse, role: 'adverse' });
    if (rand() < 0.45) parties.push({ matterId: id, entityId: pick(entityIds), role: 'related' });
  }
  return { matters, parties };
}

// ---------------------------------------------------------------------------

async function main() {
  log('\n  ADVERSE — seeding the book from the real GLEIF register\n');

  const ix = await buildIndex();

  const gulfPath = `${ROOT}data/gleif/gulf-leis.json`;
  if (!existsSync(gulfPath)) throw new Error(`missing ${gulfPath} — run the Gulf LEI fetch first`);
  const gulfAll = JSON.parse(readFileSync(gulfPath, 'utf8')) as Record<string, LeiRecord>;
  const gulfLeis = new Set(Object.keys(gulfAll));

  const { chosen, groups } = selectBook(ix, gulfLeis);
  const rows = await collectRows(chosen);
  log(`  citations       : ${rows.length} real registry rows`);

  const names = await fetchNames([...chosen]);
  const totalLeis = await totalLeiRecords();
  log(`  coverage        : ${ix.withParent.toLocaleString()} of ${totalLeis.toLocaleString()} LEIs have any parent (${((ix.withParent / totalLeis) * 100).toFixed(1)}%)`);

  const entities: Entity[] = [...chosen]
    .filter((lei) => names[lei])
    .map((lei) => {
      const n = names[lei]!;
      return {
        id: `e-${lei.slice(-6).toLowerCase()}`,
        legalName: n.name,
        country: n.country,
        jurisdiction: n.juris ?? undefined,
        lei,
      };
    });
  const byLei = new Map(entities.map((e) => [e.lei!, e.id]));
  log(`  named           : ${entities.length} entities`);

  // The core's own parser produces the citations — nothing is re-implemented here.
  const observations = parseRows(rows, {
    fileUrl: FILE_URL,
    publishDate: PUBLISH_DATE,
    hash: (s) => createHash('sha256').update(s).digest('hex'),
  });

  const all = toRelationships(observations, {
    entityIdForLei: (lei) => byLei.get(lei),
    assertedAt: BASELINE_ASSERTED,
    id: (o) => `gleif:${o.childLei}:${o.parentLei}:${o.level}:${o.validFrom}`,
  });

  const baseline = all.filter((r) => r.validFrom < CUTOFF);
  const delta = all
    .filter((r) => r.validFrom >= CUTOFF)
    .map((r) => ({ ...r, assertedAt: DETECTED_AT }));

  const rand = mulberry32(20260829);
  const { matters, parties } = buildFirm(entities.map((e) => e.id), rand);

  const book: Book = {
    entities,
    baseline,
    delta,
    matters,
    parties,
    meta: {
      generatedAt: new Date().toISOString(),
      source: { fileUrl: FILE_URL, publishDate: PUBLISH_DATE },
      cutoff: CUTOFF,
      detectedAt: DETECTED_AT,
      groups: groups.length,
      registryRows: rows.length,
      staleEdges: all.filter((r) => r.stale).length,
      register: {
        relationshipRecords: ix.records,
        leiRecords: totalLeis,
        withAnyParent: ix.withParent,
        ratio: ix.withParent / totalLeis,
      },
      ultimateOnly: all.filter((r) => r.kind === 'ultimate-parent').length,
      fiction: 'The firm, its matters, its partners and every role assignment are invented. Entities, ownership chains, dates and citations are real GLEIF records.',
    },
  };

  writeFileSync(OUT, JSON.stringify(book, null, 1));

  log(`\n  baseline        : ${baseline.length} edges asserted ${BASELINE_ASSERTED}`);
  log(`  delta           : ${delta.length} edges beginning on/after ${CUTOFF}`);
  log(`  stale (LAPSED)  : ${book.meta.staleEdges} edges decaying, none retracted`);
  log(`  ultimate-parent : ${book.meta.ultimateOnly} register claims about the top of a group`);
  log(`  firm (FICTION)  : ${matters.length} matters, ${parties.length} party roles assigned blind`);
  log(`\n  wrote ${OUT}\n`);
}

main().catch((e) => { console.error(e); process.exit(1); });
