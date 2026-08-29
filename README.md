# Adverse

**The firm's relationship graph, kept true.**

Continuous monitoring of a law firm's book of business for conflicts that appear
*after* intake. See `PRD.md` for the product and `DECISIONS.md` for the design
commitments and the measurements behind them.

## Status

The pure core is built and tested. 136 tests, no database, no network, no mocks.

| Module | State |
|---|---|
| Entity Resolver | built — suffix equivalence, Gulf romanisation, initialisms |
| Temporal Entity Graph | built — bitemporal, cycle-safe, authority-ordered traversal |
| Change Detector | built — transitive closure diff, materiality, action grouping |
| Conflict Engine | built — weakest-link rubric over registry/published/inferred |
| Registry Adapter (GLEIF) | built — RR parsing, delta idempotence, typed citations |
| Enrichment, Dispatch, Orchestrator, Evidence, Local Triage | not started |

## Quick start

```bash
npm install
npm test                                   # 136 tests, ~40ms
npx tsx packages/core/scripts/replay.ts    # end-to-end on real GLEIF data
```

## The replay

`packages/core/scripts/replay.ts` runs the whole pipeline against **real** registry
rows — nothing mocked, the firm's matters the only fictional input:

```
registry rows -> observations -> assert -> diff -> group -> re-check
```

On 24 August 2026 GLEIF published two rows: Navig8 Topco Holdings acquired a direct
parent (Headway Ltd) and an ultimate parent (Abu Dhabi National Oil Company). Topco
had had no parent of any kind since it was formed.

```
BEFORE                              AFTER
CLEAR  Navig8 Topco Holdings        HARD  score 3  Headway → ADNOC
CLEAR  Navig8 Group Holdings        HARD  score 3  Topco → Headway → ADNOC
CLEAR  Navig8 Asset Management      HARD  score 3  Topco → Headway → ADNOC

ONE alert · occurred 2026-08-24 · detected 2026-08-29 · exposure 5 days
4 entities affected — 2 published by GLEIF, 2 derived
```

A firm holding anything adverse to ADNOC and acting for any Navig8 entity was
conflicted five days ago and has no process capable of noticing.

## Why the core is framework-free

`packages/core` imports nothing from Convex, React, or any provider SDK. Every
accuracy- and cost-critical decision lives in code that runs in milliseconds against
fixture tables. If a provider is swapped later, none of it moves.

Three things in here are non-obvious and were found by measurement, not reasoning —
each is documented at its call site with the number that justifies it:

1. **GLEIF period slots are unordered.** Positional parsing works on a third of rows
   and silently writes wrong dates on the rest.
2. **A GLEIF delta is a *record-touched* feed, not an *ownership-changed* feed.**
   ~90% of parent rows are annual re-certifications.
3. **`LAPSED` means the filer stopped re-certifying, not that ownership ended.**
   Treating it as an ending silently clears real conflicts.
