# Adverse

**The firm's relationship graph, kept true.**

A conflicts CRM for law firms. Built for Collabute × TheBlock, Dubai — 30 August 2026.

---

## The problem

Before a law firm can act for a client, it must confirm that doing so does not conflict
with anyone it already represents. This is a professional-conduct obligation, and a
missed conflict can cost a matter, a client, or the firm's licence.

The lookup is trivial. The problem is that the answer **decays**.

A conflicts check is an *event*. It runs once, at intake, and is then written into the
record as though it were permanent. Meanwhile the corporate world it describes keeps
moving — companies are acquired, groups restructure, parents change.

```
     MATTER OPENED                                          TODAY
     2026-01-14                                             2026-08-29
          │                                                      │
 ┌────────▼─────────┐                                 ┌──────────▼────────┐
 │ Conflicts check  │                                 │ Nothing re-runs.  │
 │ run properly.    │                                 │ The firm still    │
 │ Verdict: CLEAR   │                                 │ believes: CLEAR   │
 └──────────────────┘                                 └───────────────────┘
          │                                                      ▲
          └───────────────────  7 months  ──────────────────────┘
                                    │
                     2026-08-24     │  the client's ultimate parent
                                    │  becomes the party you are suing
                                    ▼
                      ╔═════════════════════════════╗
                      ║   THE CONFLICT EXISTS NOW   ║
                      ║   No process can notice it. ║
                      ╚═════════════════════════════╝
```

Firms discover these by accident — in a partners' meeting, from a journalist, or from
opposing counsel, which is the worst of the three.

**A firm with 400 open matters is carrying an unknown number of live conflicts right
now, and has no mechanism capable of finding them.**

---

## What Adverse does

It treats the relationship graph as a claim about the world that decays, rather than a
record to be written. It watches the register, and when ownership moves under the book,
it re-runs the affected checks and reports only what changed.

The sentence that sells it, which no firm can currently answer:

> *"You have N conflicts in your book right now that were not conflicts when you opened
> those matters."*

---

## The proof — real data, nothing mocked

On **24 August 2026** GLEIF published two rows. Navig8 Topco Holdings, which had never
had a parent of any kind, acquired both a direct parent and an ultimate parent.

```
  BEFORE 2026-08-24                    AFTER 2026-08-24

                                       Abu Dhabi National Oil Company  (AE)
                                         │   ◄── adverse party on M-2291
                                         └── Headway Ltd               (BM)
  Navig8 Topco Holdings  (MH)  ────►           └── Navig8 Topco        (MH)
    ├── Navig8 Asset Mgmt  (2017)                    ├── Navig8 Asset Mgmt
    └── Navig8 Group Hldgs (2019)                    └── Navig8 Group Hldgs

  verdict: CLEAR                          verdict: HARD   chain score 3
                                          exposure window: 5 days
```

A firm that onboarded Navig8 Topco before 24 August ran a **correct** check that
returned `clear`. If it holds anything adverse to ADNOC, it has been conflicted since
five days ago and nothing in its process can tell it.

### The half a register cannot give you

The register named two companies. Four changed hands.

```
   what GLEIF published            what actually changed ultimate owner
   ────────────────────            ────────────────────────────────────
   ✓  Navig8 Topco Holdings        ✓  Navig8 Topco Holdings
   ✓  Headway Ltd                  ✓  Headway Ltd
                                   ✗  Navig8 Group Holdings   ← DERIVED
                                   ✗  NAVIG8 INC.             ← DERIVED
   ────────────────────            ────────────────────────────────────
   2 filings                       4 conflicted entities
```

Diffing only *published* edges misses the subsidiary two levels down — which is exactly
the failure the product exists to catch. Adverse diffs each entity's **derived ultimate
owner**, so the whole subtree moves with its parent.

And it raises **one alert per corporate action**, not one per entity. An acquisition
high in a large group must not produce hundreds of alerts.

---

## How a verdict is reached

`PRD.md` forbids a verdict resting on a score the firm cannot inspect or reproduce, so
the rubric is small integers, printed in the app beside every chain:

```
  authority    registry 3  │  published 2  │  inferred 1
  confidence   high     3  │  medium    2  │  low      1

  link   = min(authority, confidence)        stale link → −1  (floor 1)
  chain  = min(link) across every hop from client to adverse party

  chain ≥ 3  →  HARD       blocks an engagement letter
  chain = 2  →  POSSIBLE   an analyst decides
  chain ≤ 1  →  POSSIBLE, flagged thin
```

A partner can re-derive any verdict on paper. `thresholdVersion` is recorded on every
check, so the standard itself is auditable over time.

---

## Architecture

The accuracy- and cost-critical decisions live in a core that imports nothing from any
framework or provider, and runs in milliseconds against fixture tables.

```
  GLEIF golden copy                packages/core — framework-free, 138 tests, ~40ms
  485,904 records        ┌──────────────────────────────────────────────────┐
  259,142 ownership      │  resolver   name → entity  (suffixes, Arabic,    │
  edges                  │                             initialisms)         │
        │                │  graph      bitemporal slices, cycle-safe walk   │
        ▼                │  detector   transitive diff → corporate action   │
  ┌────────────┐  rows   │  conflict   weakest-link rubric → verdict        │
  │  registry  │────────►│  gleif      RR parsing, idempotence, citations   │
  │  adapter   │         └──────────────────────────────────────────────────┘
  └────────────┘                            │
                                            ▼
                         packages/web/src/engine.ts    ◄── the ONLY seam
                                            │
                          ┌─────────────────┴──────────────────┐
                          ▼                                    ▼
                  src/store.ts                          7 UI modules
             one mutation per write             Dashboard · Alerts · Checks
          localStorage today → Convex           Matters · Entities · Coverage
                    tomorrow                            · Settings
```

**Bitemporal by design.** Relationships carry *when ownership held in the world*
(`validFrom`/`validTo`) separately from *when Adverse learned it*
(`assertedAt`/`retractedAt`). Without both axes, a reconstruction shown to a regulator
claims the firm knew things it could not have known — manufacturing negligence rather
than defending against it.

---

## The user journey

```
  sign in ──► load the book ──► FIRST FULL PASS ──► the application
  (mocked)    1,201 entities    every matter          │
                                checked, live         ├── Dashboard   the queue
                                     │                ├── Alerts      triage
                                     ▼                ├── Checks      decisions
                          28 hard · 13 possible       ├── Matters     the book
                              79 clear                ├── Entities    the graph
                                                      ├── Coverage    what's dark
                                                      └── Settings
```

The first pass runs **in front of the analyst**, against their own book. A number that
simply appears asks to be trusted; a number you watch being derived does not.

### Two things the product is careful about

**A verdict is computed; a decision is recorded.** They are separate objects. A partner
accepting an engagement over a `hard` verdict is a legitimate act with a written
rationale — and it is exactly what a regulator asks to see. If the decision overwrote
the verdict there would be nothing left to show them.

**Suppress and dispute are different acts.** They look similar and are not:

```
                 SUPPRESS                      DISPUTE
  scope          one alert × one matter        one ownership edge
  the graph      untouched                     edge leaves traversal
  blast radius   that alert only               EVERY matter re-checked
  recurrence     a new change re-raises it     permanent until superseded
  requires       —                             a written reason, audit-logged
```

Conflating them is dangerous: dismissing one noisy alert would drop an ownership edge
other matters depend on, and removing a parent edge is the single move that can turn
`hard` into `clear` — the system silently clearing a real conflict. The UI makes the
analyst choose; it never offers one menu.

---

## Quick start

```bash
npm install
npm test                                          # 138 tests, ~40ms
npx vite-node packages/core/scripts/replay.ts     # end-to-end on real GLEIF data
npm run dev --workspace @adverse/web              # the app, on :5273
```

`vite-node` rather than `tsx` because it is already installed and resolves the core's
TypeScript sources directly. Run from the repo root.

To rebuild the seed book from the register (needs `data/gleif/`, ~2 min):

```bash
npx vite-node packages/web/scripts/seed-book.ts
```

---

## What is real and what is invented

**Real:** every entity, every ownership chain, every date, every citation. Sourced from
the GLEIF Level 2 relationship golden copy published 2026-08-29 — open licence, express
reuse. 1,464 registry records are cited, each with the SHA-256 of the exact row.

**Invented:** the firm, its matters, its partners, and every role assignment.

Roles are assigned **blind** — parties drawn at random and never checked for collisions
— so anything the first scan surfaces is a property of real ownership data rather than
something planted. That is the only thing that makes the onboarding number worth
anything.

Book shape turned out to be a measured constraint, not a preference. With `E` entities
and `M` matters assigned blind, entities landing on *both* sides of the book go as
`M²/E`:

| Entities | Groups | Matters | First scan |
|---:|---:|---:|---|
| 203 | 7 | 63 | 48 hard / 63 — noise |
| 202 | 57 | 400 | 382 hard / 400 — everything flagged |
| **1,201** | **349** | **120** | **28 hard · 13 possible · 79 clear** |

---

## Measured, not assumed

Each of these was found by measuring the register and is documented at its call site
with the number that justifies it.

1. **GLEIF period slots are unordered.** `Period.1` is `ACCOUNTING_PERIOD` 716 times and
   `RELATIONSHIP_PERIOD` 367 times. Positional parsing works on a third of rows and
   silently writes wrong dates on the rest — corrupting the one axis that cannot be
   retrofitted.
2. **A delta is a *record-touched* feed, not an *ownership-changed* feed.** Of 1,084
   parent rows in one day, 99 describe a relationship that began this year. Emitting a
   change per row would produce ~90% false alerts.
3. **`LAPSED` means the filer stopped re-certifying, not that ownership ended.** 126 rows
   a day. Retracting on that signal turns `hard` into `clear` — every other failure here
   is noisy; this one is silent.
4. **10.3% of Level 2 coverage has an ultimate parent and no direct parent** — Headway
   Ltd among them. So `parent` and `ultimate-parent` are distinct edge kinds, and
   traversal prefers the published chain, using the ultimate claim only to bridge a gap.
5. **There are no diamonds.** Across 259,142 active ownership edges, *zero* entities have
   two distinct direct parents. The family tree needs no graph-layout library.

### Registry coverage is 4.1%, and that is the honest open question

Measured over the whole register: **140,076 of 3,415,815** LEI holders have any
discoverable parent. Per country: 3.4% UAE, 3.7% US, 2.2% Saudi Arabia, 1.8% UK — sparse
everywhere, not a regional problem.

The seeded book's *own* coverage is 100%, because it was sampled from groups that
already had edges. That is an artefact and never a finding — the app says so on the
Coverage screen, directly under the number. What watches the other ~96% of a real firm's
book is undesigned, and it is the largest open question in this product.

---

## Status

| Module | State |
|---|---|
| Entity Resolver | built — suffix equivalence, Gulf romanisation, initialisms |
| Temporal Entity Graph | built — bitemporal, cycle-safe, authority-ordered traversal |
| Change Detector | built — transitive closure diff, materiality, action grouping |
| Conflict Engine | built — weakest-link rubric over registry/published/inferred |
| Registry Adapter (GLEIF) | built — RR parsing, delta idempotence, typed citations |
| Seed book generator | built — 1,201 real entities across 349 real groups |
| Web app | built — mocked auth, onboarding, 7 modules, persisted state |
| **Devin · Convex · Context.dev** | **not connected** — listed in `Settings` with what each would do |
| Memo export, timeline, claim adjudication | not built |
| Enrichment, Orchestrator, Local Triage | not started |

Nothing in the app fakes a connected integration. A placeholder that looks live is worse
than an empty slot.

Further reading: `PRD.md` for the product, `DECISIONS.md` for the 18 design commitments
and the measurements behind them, `HANDOFF.md` to pick the work up.
