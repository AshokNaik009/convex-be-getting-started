# Handoff — Adverse

Written 2026-08-29. Read this first, then `DECISIONS.md`. `PRD.md` is the product
spec but is **not** authoritative where `DECISIONS.md` contradicts it — several of its
claims were measured against live data and found wrong.

---

## Where things stand in one paragraph

The pure core is built, tested and proven end-to-end against real registry data, and
there is now a **working web UI on top of it**, driven by a **seed book of 1,201 real
GLEIF entities**. 138 tests run in ~40ms with no database, no network and no mocks.
Enrichment, Devin dispatch, the orchestrator, evidence memos, local triage and the
Convex backend are still not started — the UI runs the pure core directly in the
browser against a generated `book.json`, which is why it needs no backend to demo.

**Deadline context:** `InitalPRD.md` is scoped to a hackathon on **30 August 2026,
10:00–18:00** (Collabute × TheBlock, Dubai; required partners Devin, Convex,
Context.dev). Of the three required partners, **none is wired in yet** — that is the
biggest remaining gap against the event's own rules, ahead of any further UI work.

## Verify it still works

```bash
cd /Users/ashoknaik/claude-experiments/devin-hck
npm install
npm test                                    # expect 138 passed, ~40ms
npx tsc --noEmit --project packages/core    # expect clean
npx vite-node packages/core/scripts/replay.ts   # the end-to-end proof

npm run dev --workspace @adverse/web        # the UI, on http://localhost:5273
```

`vite-node` is used rather than `tsx` because it is already installed and resolves the
core's TypeScript sources directly. It must be run **from the repo root**.

To rebuild the seed book from the register (needs `data/gleif/`, ~2 min):

```bash
npx vite-node packages/web/scripts/seed-book.ts
```

The replay should print three clients flipping `CLEAR` → `HARD` with `score 3`, one
alert, a 5-day exposure window, and a registry citation. If it doesn't, something
regressed — that script is the canary.

---

## Repository layout

```
PRD.md              product spec (v2, 124 stories) — NOT authoritative where DECISIONS.md differs
InitalPRD.md        the original hackathon plan; has the build timetable and demo script
DECISIONS.md        14 design decisions + measured facts. Read this second.
README.md           short orientation
HANDOFF.md          this file

packages/core/      framework-free TypeScript. No Convex, React, or provider SDK imports.
  src/types.ts        domain types; bitemporal relationships, authority vs confidence
  src/resolver.ts     Entity Resolver — suffixes, Gulf romanisation, initialisms
  src/graph.ts        Temporal graph — slicing, traversal, assert, family tree
  src/detector.ts     Change Detector — transitive diff, materiality, action grouping
  src/conflict.ts     Conflict Engine — weakest-link integer rubric
  src/registry/gleif.ts   GLEIF RR adapter — parsing, citations, staleness
  test/*.test.ts      138 tests, table-driven, real fixtures
  test/fixtures/gleif-rows.json   REAL GLEIF rows (committed, 20KB)
  scripts/replay.ts   end-to-end pipeline against real data

packages/web/       Vite + React. Imports the core's TS sources directly; no backend.
  scripts/seed-book.ts   builds the book from the RR golden copy + the LEI API
  scripts/lib/csv.mjs    streaming CSV reader for the 242MB golden copy
  src/data/book.json     GENERATED. 1,201 real entities, 120 fictional matters
  src/engine.ts          the ONLY file that touches the core. Thin wrappers only.
  src/screens.tsx        Overview / Alerts / Intake / The book
  src/components.tsx     verdict panel, family tree, evidence, triage controls
  src/styles.css         the Cohere design system as tokens

data/gleif/         gitignored. Real GLEIF files, copied out of the session scratchpad
                    so they survive. See "If data/ is missing" below.
```

**Not a git repo yet.** `git init` is probably the first thing to do.

---

## What is built

| Module | State | Tests |
|---|---|---|
| Entity Resolver | done | 36 |
| Temporal Entity Graph | done | 26 |
| Change Detector | done | 30 |
| Conflict Engine | done | 25 |
| Registry Adapter (GLEIF) | done | 19 |
| Seed book generator | done | — |
| Web UI (4 screens) | done | — |
| Enrichment | not started | — |
| Investigation Dispatch | not started | — |
| Investigation Orchestrator | not started | — |
| Evidence & Trace / memos | not started | — |
| Monitoring Scheduler | not started | — |
| Coverage Planner | not started | — |
| Local Triage | not started | — |
| Convex backend | not started | — |
| Devin dispatch | not started | — |
| Context.dev enrichment | not started | — |

---

## The three things that will bite you

These were found by measuring real data, not by reasoning. Each is documented at its
call site with the number that justifies it. **Do not "simplify" any of them.**

1. **`Relationship.Period.N` slots are unordered.** In the 2026-08-29 LastDay parent
   rows, `Period.1` is `ACCOUNTING_PERIOD` 716 times and `RELATIONSHIP_PERIOD` only
   367 times. You must select the slot by matching `periodType`. Positional parsing
   *works* on a third of rows and silently writes wrong `validFrom` dates on the rest,
   corrupting the bitemporal axis — the one thing D4 says cannot be retrofitted.
   See `relationshipPeriod()` in `src/registry/gleif.ts`.

2. **A GLEIF delta is a *record-touched* feed, not an *ownership-changed* feed.** Of
   1,084 parent rows in one day, only 99 describe a relationship that began in 2026.
   The rest are annual re-certifications. This is why `assertRelationship` is
   value-idempotent and why the Registry Adapter observes rather than emitting change
   sets (D3). Bypassing that produces ~90% false alerts.

3. **`Registration.RegistrationStatus = LAPSED` means the filer stopped
   re-certifying, not that ownership ended.** 126 parent rows a day. Retracting an
   edge on this signal turns `hard` into `clear` — the system silently clearing a real
   conflict. Lapsed edges decay and stay in traversal (D10). Only positive evidence of
   divestment retracts a parent edge.

A fourth, found while running the pipeline: **GLEIF publishes an ultimate parent with
no direct parent for 13,610 entities (10.3% of Level 2 coverage)**, Headway Ltd in the
ADNOC chain among them. `parent` and `ultimate-parent` are therefore distinct edge
kinds, and traversal prefers the published chain and falls back to the ultimate claim
only to bridge a gap. See D9a.

---

## The demo spine — real, verified data

Everything below is real and was verified against GLEIF on 2026-08-29. Only the firm
and its matters are fictional.

```
BEFORE 2026-08-24                    AFTER 2026-08-24
                                     Abu Dhabi National Oil Company  (AE)
                                       └── Headway Ltd  (BM)
Navig8 Topco Holdings (MH)  ───────►         └── Navig8 Topco Holdings (MH)
  ├── Navig8 Asset Mgmt (2017)                     ├── Navig8 Asset Mgmt (2017)
  └── Navig8 Group Holdings (2019)                 └── Navig8 Group Holdings (2019)
```

Navig8 Topco had **no parent of any kind** before 2026-08-24. A firm that onboarded it
earlier ran a *correct* check that returned `clear`. If it holds anything adverse to
ADNOC it is conflicted as of five days ago, and no process at the firm can notice.

| Entity | LEI |
|---|---|
| Abu Dhabi National Oil Company | `5493009O1JMLWDLTIC26` |
| Headway Ltd | `254900FZ79QUE9KPHH53` |
| Navig8 Topco Holdings Inc | `25490070NPSBZI4PCS52` |
| Navig8 Group Holdings Inc | `25490002A1H9KM6I8Q65` |
| Navig8 Asset Management Holdings Inc | `254900PU83932K314L39` |
| Integr8 Fuels Holding Inc | `254900LDPXBOIIZD1G32` |

Two supporting cases in the same month's data:

- **Investcorp** appears in GLEIF as `انفستكورب القابضة ش.م.ب (مقفلة)` — Arabic script
  against a book that would say "Investcorp Holdings BSC(c)". Real transliteration
  mess, not a fixture someone invented.
- **Marex MENA Ltd** (Dubai) and **Marex Capital (AD) Ltd** (Abu Dhabi) both moved
  under Marex Group Ltd (Bermuda) on 2026-07-01 — two local entities, one parent.
  `DECISIONS.md` D2 calls this "a genuine diamond". **It is not** — see the corrections
  below. They are siblings, which is a different shape and a weaker claim.

---

## Corrections found while building the UI (2026-08-29, later session)

Each of these was measured against the full register, not reasoned about.

### 1. There are no diamonds. Not one.

Across all **259,142 ACTIVE ownership edges** in the golden copy, **zero entities have
two or more distinct active direct parents**. `DECISIONS.md` D2's "Marex … a real
diamond" is wrong: Marex MENA and Marex Capital (AD) are *siblings under one parent*.

Diamonds do appear in the rendered tree, but they come from a different mechanism —
`childrenOf` returns both `parent` and `ultimate-parent` edges, so an entity with a
published parent *and* a register claim about its group head hangs in two places.
That is what `TreeNode.repeated` protects against.

**Consequence:** HANDOFF's original advice to reach for React Flow + elkjs "because
naive tree renderers break on the diamonds" rests on a premise that does not hold. The
UI renders the tree as an indented list with CSS connectors, in ~40 lines, and it is
correct. Do not add a graph-layout dependency without first finding a structure that
actually needs one.

### 2. `familyTree` contradicted `ultimateOwner` (fixed, 2 new tests)

`ultimateOwner` prefers the published chain and consults an ultimate claim only where
the direct chain runs out (D9a). `familyTree` did not, so every ADNOC subsidiary
rendered **twice** — once under its real parent, once under ADNOC because the register
also names ADNOC as its ultimate. Both were marked correctly; it still read as two
companies. `familyTree` now applies the same rule. The ADNOC tree renders exactly the
diagram above.

### 3. Book shape is a measured constraint, not a preference

With `E` entities and `M` matters assigned blind, entities landing on *both* sides of
the book go as **M²/E**. This was learned the hard way:

| Entities | Matters | Result |
|---:|---:|---|
| 203 (7 groups) | 63 | 48 hard / 63 — noise |
| 202 | 400 | 382 hard / 400 — everything flagged |
| **1,201 (349 groups)** | **120** | **28 hard / 13 possible / 79 clear** |

A firm's book is *larger* than its matter count, and its 200 companies sit in ~100
groups, not 7. D13's "~200 real entities" is too small to support a realistic matter
count without the scan flagging everything — which is the alert-fatigue failure
`PRD.md` names as the primary product risk. The book leads; the firm follows.

### 4. Registry coverage independently re-measured: 4.1%

`140,076 of 3,415,815` LEI holders have any parent edge — computed over the whole file
rather than sampled, and it lands on D13's sampled figure. `seed-book.ts` recomputes it
on every run and writes it to `book.meta.register`.

**The trap:** the seeded book's *own* coverage is **100%**, because the book was sampled
from groups that already had edges. It is an artefact of the seed and must never be
quoted as a finding. The UI states this explicitly on the "The book" screen, directly
under the number. Do not remove that caption.

### 5. The core needed a per-slice adjacency index

`traversable()` re-filtered all relationships on every `parentsOf` / `childrenOf` call,
so a hop cost O(edges) and a book-wide scan cost seconds:

| | before | after |
|---|---:|---:|
| `scanBook` (120 matters, 1,464 edges) | 4,284 ms | 1,005 ms |
| `diff` + `groupIntoActions` | 262 ms | 2 ms |

Behaviour is unchanged — only the constant factor. The index is a `WeakMap` keyed to
the slice, which is immutable and already the unit these functions operate on.

### 6. Under blind assignment, the ADNOC alert touches zero matters

The flagship case detects perfectly — 3 published rows, 2 entities derived, 5-day
exposure — but no Navig8 entity happened to be drawn onto a matter, so it affects no
verdict. **This is the honest outcome of D13 and it was left alone.** The emergent new
conflict comes from Marex instead: `DARTON COMMODITIES LTD.` went `clear → hard` when
Marex Group became its ultimate owner on 2026-07-01, and Marex is adverse on M-2163.

If the ADNOC case must land in a demo, the *only* legitimate move is to grow the book
so more of it is on matters. **Do not hand-place Navig8 or ADNOC onto a matter** — that
converts story 114 from a finding into theatre, and a judge asking "did you seed that?"
gets a weak answer.

---

## What to build next, in order

The PRD's own sequencing note says build inward-out, and the core is done, so:

### 1. The three required partners — none is wired in

`InitalPRD.md` names Devin, Convex and Context.dev as **required**. All three are still
stubs. Against a same-day deadline this outranks any further UI polish.

- **Devin (D7, D8).** Devin's job is to *explain the change*, not find the family tree.
  The register proves *that* ownership moved; no register says *what happened*. The
  Alerts screen already has the slot for it: each action shows occurred/detected/
  exposure and has room for "what happened" above the citation. Result contract is a
  discriminated union (`familyTree` | `corporateAction`); `corporateAction` attaches
  evidence to a `changeEvent` and **asserts no edges**. `sourcesSearched` is mandatory
  and a payload missing it is rejected. Enforce the spend cap *before* the first call,
  and record a capped session as `capped`, distinct from `failed`.
- **Convex.** Schema mirroring `src/types.ts`; relationships need **all four** temporal
  fields. The UI currently reads `book.json` through `src/engine.ts` and nothing else,
  so `engine.ts` is the single seam to swap — every screen goes through it.
- **Context.dev.** Enrichment for the ~96% of a book with no registry edge. This is the
  dark-book tier and is entirely undesigned.

### 2. Seed book generator — DONE

`packages/web/scripts/seed-book.ts`. 1,201 real entities across 349 real groups, with
the ADNOC/Navig8, Marex and Investcorp anchors carried in by LEI so they cannot drop
out. Roles are assigned blind — read the header comment before changing anything in it.

### 3. Web UI — DONE (4 screens)

Overview (the headline number), Alerts (one per corporate action, with the two-button
triage), Intake (verdict + family tree + rubric), The book (coverage + every matter
re-checked). Suppress and dispute are genuinely separate: disputing an edge re-checks
all 120 matters and visibly moves the headline.

**Not built in the UI:** memo rendering / export, the timeline (`history()` is unused),
`conflictingParentClaims()` adjudication, and any persistence — disputes live in React
state and vanish on reload.

### 4. GLEIF delta ingest as a scheduled function

Wrap `parseRows` → `toRelationships` → `assertRelationship` → `diff` → `groupIntoActions`.
`scripts/replay.ts` is the reference implementation to port.

### 5. Everything else
Enrichment (Context.dev), Evidence/memo rendering, Coverage Planner, Monitoring
Scheduler, Local Triage (Electron + GLiNER).

---

## Open questions carried forward

- **Registry coverage is 2–4%, everywhere.** This is now MEASURED and it is the
  biggest open product question. Only 140,126 of 3,415,815 LEIs (4.1%) have any parent
  edge at all. Sampled per country, the share of LEI holders with a discoverable
  parent is:

  | Country | Sampled | With a GLEIF parent |
  |---|---|---|
  | UAE | 1,200 | 41 (**3.4%**) |
  | US | 1,200 | 44 (**3.7%**) |
  | Saudi Arabia | 1,200 | 27 (**2.2%**) |
  | UK | 1,200 | 21 (**1.8%**) |

  Two consequences. First, `PRD.md:250` ("the registry tier is what makes monitoring
  economically viable") does not survive contact with the data — the cheap path covers
  a few percent of a book, not most of it. Sizing any sweep budget on the PRD's
  assumption will be wrong by an order of magnitude. Second, the PRD's worry that
  coverage would be "thin for privately held Gulf holding companies" specifically is
  **not** borne out: UAE at 3.4% is level with the US and better than the UK. The
  problem is not regional, it is that GLEIF Level 2 is sparse everywhere. The
  beachhead argument is unharmed; the economics argument needs rewriting.

- **What watches the dark book** — the Context.dev sweep tier was never designed, and
  the numbers above mean it carries ~96% of the book rather than being a fallback.
  UAE has 9,299 LEI records in total.
- **DIFC / ADGM / DFSA terms of use** — still blocking before any non-GLEIF registry
  adapter is built. GLEIF is unaffected: open licence, express reuse.
- **GLiNER on legal prose** — unvalidated; if extraction is poor the local tier becomes
  an Ollama-hosted model and the hardware requirement rises.

---

## If `data/` is missing

It is gitignored and ~270MB. Re-fetch:

```bash
mkdir -p data/gleif && cd data/gleif

# Discover current file URLs (publish date changes daily)
curl -s "https://goldencopy.gleif.org/api/v2/golden-copies/publishes/rr?per_page=1" \
  | python3 -c "import json,sys; d=json.load(sys.stdin)['data'][0]; \
      print(d['full_file']['csv']['url']); \
      print(d['delta_files']['LastDay']['csv']['url']); \
      print(d['delta_files']['LastMonth']['csv']['url'])"

# then curl each URL and unzip
```

**Note:** deltas are relative to *today*. The 2026-08-24 ADNOC rows will fall out of
the LastDay and LastMonth windows as time passes. The golden copy still contains them
(the relationship is ACTIVE with `RELATIONSHIP_PERIOD` start 2026-08-24), and the
committed `packages/core/test/fixtures/gleif-rows.json` holds the exact rows already —
so the tests and the replay do not depend on `data/` at all. Only the seed-book
generator needs the golden copy.

Useful API endpoints:
- `https://goldencopy.gleif.org/api/v2/golden-copies/publishes/rr` — RR files + deltas
- `https://api.gleif.org/api/v1/lei-records?filter%5Blei%5D=A,B,C` — batch LEI lookup
- `https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalAddress.country%5D=AE`
  — note the URL-encoded brackets; unencoded ones fail silently in zsh

---

## Conventions worth keeping

- **The core imports nothing framework-specific.** That is the load-bearing decision.
  Every accuracy- and cost-critical call lives in code that runs in milliseconds
  against fixture tables.
- **Tests assert external behaviour, never internals.** No call counts, no private
  helpers, no intermediate state. Table-driven with named cases so a failure names the
  scenario.
- **Regression cases carry a comment naming the pattern that produced them.** The
  period-slot and LAPSED cases are documentation as much as tests.
- **Under-matching and over-matching are weighted equally** in the resolver fixtures.
  A resolver that never matches is as broken as one that matches everything.
- **The false-positive suite in `detector.test.ts` matters more than the
  true-positive one.** An over-firing detector trains analysts to ignore alerts, which
  fails silently and is unrecoverable — the product looks alive while delivering
  nothing.
