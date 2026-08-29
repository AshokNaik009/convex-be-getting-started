# Adverse — Design Decisions

Record of the design interview held 2026-08-29, resolving `PRD.md` v2 into buildable
commitments. Each decision names what was chosen and why. Where a decision contradicts
`PRD.md`, that is called out explicitly — the PRD is not silently authoritative.

Findings marked **measured** were verified against live GLEIF data on 2026-08-29, not
taken from the PRD.

---

## D1 — PRD v2 is the build target

`PRD.md` v2 (124 stories, 12 modules) is the scope, not `InitalPRD.md`'s hackathon slice.
Build inward-out and accept that outer layers land as stubs.

**Consequence:** build order is the only thing protecting an end-to-end path. The pure core
(Resolver, Graph, Detector, Conflict Engine) is built and tested first, because every
outer layer is worthless on top of broken matching.

## D2 — Change is demonstrated by replaying a real GLEIF delta

Monitoring needs two observations separated by time, and there is no elapsed time. Rather
than manufacture a second state, seed the graph from a GLEIF golden copy dated before the
event and ingest the **real** delta that follows.

**The spine (measured, real):** Navig8 Topco Holdings Inc (LEI `25490070NPSBZI4PCS52`,
Marshall Islands) had **no parent of any kind** before 2026-08-24. It sat at the top of its
own group — direct parent of Navig8 Asset Mgmt Holdings since 2017-09-14 and Navig8 Group
Holdings since 2019-03-01. On **2026-08-24** it acquired both a direct parent (Headway Ltd,
`254900FZ79QUE9KPHH53`, Bermuda) and an ultimate parent: **Abu Dhabi National Oil Company**
(`5493009O1JMLWDLTIC26`, AE/Abu Dhabi).

A firm that onboarded Navig8 Topco before 24 August ran a *correct* check that returned
`clear`. If it holds anything adverse to ADNOC it is conflicted as of five days ago, and no
process at the firm can notice. That is the PRD's opening paragraph, evidenced by an
official register, with a real `occurredAt`.

Two supporting cases in the same month's data:
- **Investcorp** appears in GLEIF as `انفستكورب القابضة ش.م.ب (مقفلة)` — Arabic script
  against a book that would say "Investcorp Holdings BSC(c)". The transliteration
  differentiator, in production registry data.
- **Marex MENA Ltd** (Dubai) and **Marex Capital (AD) Ltd** (Abu Dhabi) both moved under
  Marex Group Ltd (Bermuda) on 2026-07-01 — two local entities, one parent, a real diamond.

## D3 — The Registry Adapter observes; the Change Detector diffs

**Contradicts `PRD.md:355`**, which says the adapter "emits change sets directly into the
monitoring path, bypassing sweeps entirely."

**Measured:** a GLEIF delta is a *record-touched* feed, not an *ownership-changed* feed.
In the 2026-08-29 LastDay RR delta, 1,084 rows carried parent relationships. Only **99**
described a relationship that began in 2026; the rest were present because
`Registration.LastUpdateDate` was bumped by annual re-certification. Emitting one ChangeSet
per delta row produces ~90% false parent-change alerts — precisely the alert-fatigue failure
the PRD names as its primary product risk, arriving down the path the PRD calls most reliable.

**Decision:** the adapter normalises delta rows into plain observations and asserts them.
`Graph.assert()` is value-idempotent, so re-certifying an unchanged parent writes nothing.
The Change Detector then diffs graph-before against graph-after. One diff path, shared by
registry, perception and investigation tiers. Materiality is decided in exactly one pure module.

## D4 — The graph is bitemporal

**Extends `PRD.md:370`**, which gives relationships only `validFrom` / `validTo` /
`supersededBy` while putting `occurredAt` *and* `detectedAt` on `changeEvents`.

Relationships carry two independent axes:
- `validFrom` / `validTo` — when the ownership held **in the world**
- `assertedAt` / `retractedAt` — when Adverse **learned** it

`asOf(date, lens)` takes `'known'` or `'true'`. Single-axis breaks story 75: `asOf(March)`
would return facts discovered in August, so the reconstruction shown to a regulator claims
the firm knew things it could not have known — manufacturing negligence rather than
defending against it.

GLEIF supplies both timestamps per record, so single-axis actively discards data already in hand.

## D5 — The LEI bind is an evidenced assertion, not a scalar

**Contradicts `PRD.md:369`**, which models `leiCode` as a bare field on `entities`.

The bind is the join the entire monitoring product hangs on, and it is the one claim where
being wrong is silent: a wrong bind monitors a different company and reports `clear` forever.
It therefore carries the same machinery as every other claim — source, authority, confidence,
dispute, both time axes.

Three bands:
- score ≥ 0.92 **and** jurisdiction agreement → auto-bind
- 0.75 – 0.92 → analyst confirmation task
- < 0.75 → unbound, and shown as **dark** rather than silently absent

Story 122 (registry coverage across the book) then falls out as a query rather than a metric
to be invented.

## D6 — The Detector diffs transitive ultimate ownership; one alert per corporate action

GLEIF published exactly two rows on 2026-08-24 (Topco, Headway). But Topco's entire subtree —
Navig8 Asset Mgmt, Navig8 Group Holdings and their children — also changed ultimate owner,
and the register never says so.

Diffing only published edges misses a subsidiary two levels below the acquired company, which
is the exact failure in the PRD's first paragraph. So the Detector diffs each entity's
**derived ultimate owner**.

Alerts are keyed to the **corporate action**, not the entity: one alert naming every affected
entity and matter. `alerts.affectedMatterIds` is already plural. One acquisition high in a
large group must not produce hundreds of alerts.

## D7 — Devin explains the change

Registry proves **that** ownership moved. No register will ever say **what happened** — no
acquisition, no announcement, no consideration. Story 4 requires it: *"a newly detected
conflict should name the corporate action that caused it."*

When the Detector fires a material change, Dispatch briefs Devin with the registry finding and
asks for the corporate action behind it, public sources only, every fact cited. This sits on
the flagship demo path and is structurally impossible for the registry and perception tiers.

## D8 — Investigation results are a discriminated union

The two Devin jobs return different shapes and write to different places.

```ts
type Finding =
  | { kind: 'familyTree';      immediateParent, ultimateParent, subsidiaries[], directors[],
                               sourcesSearched[], confidence, notes }
  | { kind: 'corporateAction'; actionType: 'acquisition'|'merger'|'restructure'|'divestment',
                               announcedOn, effectiveOn, parties[],
                               sourcesSearched[], confidence, notes }
```

`familyTree` asserts edges into the graph. `corporateAction` attaches evidence to a
`changeEvent` and **asserts no edges** — the register already established those and outranks
inference (D3). `sourcesSearched` is mandatory on both; a payload missing it is rejected.

## D9 — Closure computed on read; detection uses the knowledge lens

Transitive closure is a pure `ultimateOwner(slice, entityId)` over a `GraphSlice`. No
materialised derived table, so there is nothing to invalidate and nothing to drift.

The Detector's before/after are `asOf(lastIngest, 'known')` and `asOf(now, 'known')` —
detection is about what the firm learned, not what was retroactively true.

### D9a — corrected during implementation

D9 originally said only *direct* parent hops become graph edges, with the ultimate owner
derived purely by traversal, on the reasoning that storing both creates two sources of
truth that can disagree.

**Measured, and it is wrong.** GLEIF publishes an ultimate parent with **no direct parent
at all** for **13,610 entities — 10.3% of its entire Level 2 coverage**. Headway Ltd, the
middle link in the ADNOC chain, is one of them: the register states its ultimate parent is
ADNOC and never names a direct one.

Under the original rule the ADNOC chain broke at Headway and all three Navig8 clients
stayed `clear` — the exact silent miss the product exists to prevent, reintroduced by an
architectural preference for tidiness.

**Corrected:** both levels become edges of *different kinds*, `parent` and
`ultimate-parent`. Traversal always prefers the published chain and consults the ultimate
claim only where the direct chain runs out, so the two never compete as sources of truth
and D9's original concern still holds.

## D10 — A lapsed registry edge decays; it is never retracted

**Measured:** 126 parent relationships per day arrive with
`Registration.RegistrationStatus = LAPSED`. Lapsed means the filer stopped re-certifying.
It does **not** mean ownership ended.

Reading LAPSED as "parent removed" retracts the edge — and retracting a parent edge can turn
a `hard` verdict into a `clear`. That is the system silently clearing a real conflict, on no
evidence, 126 times a day. Every other failure in this design is noisy; this one is quiet.

**Decision:** a lapsed edge is marked stale with decaying confidence and queued for
re-verification. It stays in traversal. It can no longer support a *new* `hard` on its own,
and it can never cause an existing `hard` to become `clear`.

**The asymmetry, stated once:** expiring evidence is not a reversed fact. Only positive
evidence of divestment retracts a parent edge.

## D11 — Evidence is typed by source

**Refines `PRD.md:288`**, which commits to single-file HTML capture as *the* snapshot
mechanism, and open decision #2, which flags snapshot storage growth as blocking.

The registry path has no page to capture. A GLEIF fact's provenance is a CSV row inside a
versioned zip at a stable publisher-hosted URL — immutable, independently re-fetchable by a
regulator, and stronger evidence than a screenshot.

```ts
RegistryCitation { fileUrl, publishDate, recordHash, rawRow }   // ~400 bytes
PageSnapshot     { url, capturedAt, storageRef }                // ~0.5–2 MB
```

The memo renders both, marked by authority (story 118). Snapshot storage growth now tracks
only web-sourced facts, which collapses most of open decision #2.

## D12 — Verdicts use a weakest-link score over a published integer rubric

`hard` blocks an engagement letter. A false `hard` costs a live fee; a false `clear` costs a
professional-conduct breach. These fail in opposite directions.

`PRD.md:298` forbids a verdict resting on a score the firm cannot inspect or reproduce, so
the rubric is small integers from a table printed in the memo:

```
authority    registry 3 | published 2 | inferred 1
confidence   high     3 | medium    2 | low      1

link  = min(authority, confidence)
chain = min(link) across every link from client to adverse party
stale link → −1 (floor 1)

chain ≥ 3 → hard
chain = 2 → possible
chain ≤ 1 → possible, flagged thin
```

A partner can re-derive any verdict on paper. `thresholdVersion` is recorded on every check
so the standard is auditable over time (story 53).

## D13 — The seed book is sampled from real GLEIF groups

Story 114 makes onboarding the proof: *"the first full pass surfaces conflicts that already
exist today."* That is only true if they were not planted.

~200 **real** entities drawn from the RR golden copy — including the ADNOC/Navig8, Marex and
Investcorp groups — with real chains, real depth, real diamonds and real transliteration mess.
Matters, roles and the firm are fictional and clearly labelled as such.

Roles are assigned without checking for collisions, so the baseline scan finds group-level
conflicts nobody planted. Coverage ratio and cost-per-check become measured numbers rather
than chosen ones.

## D14 — Suppress and dispute are different acts

Stories 25 and 80 look similar and are not. After D6 an alert covers a whole blast radius, so
conflating them is dangerous: dismissing one noisy alert would drop an ownership edge other
matters depend on, and per D10 removing a parent edge is the one move that can turn `hard`
into `clear`.

| | Suppress | Dispute |
|---|---|---|
| Scope | `changeEvent` × `matter` | a relationship edge |
| Graph | untouched | edge excluded from traversal |
| Blast radius | one alert, one matter | every matter re-checked |
| Recurrence | a new change re-raises | permanent until superseded |
| Requires | — | written reason, audit-logged |

Two buttons. The UI must make the analyst choose.

---

## Measured facts (GLEIF, 2026-08-29)

| Fact | Value |
|---|---|
| RR golden copy | 485,904 relationship records, 23 MB zipped |
| RR LastDay delta | 2,831 rows, 125 KB |
| Parent rows in LastDay delta | 1,084 |
| …that began in 2026 | 99 (~9% signal) |
| …with `RegistrationStatus = LAPSED` | 126 |
| …with a relationship end date | 0 |
| Distinct LEIs holding a parent edge | 140,126 |
| Distinct parents | 54,034 |
| Children with a DIRECT parent | 126,516 |
| Children with an ULTIMATE parent | 132,690 |
| **Ultimate parent published, no direct parent** | **13,610 (10.3%)** |
| Total LEI records | 3,415,815 |
| **LEIs with a discoverable parent** | **~4.1%** |
| UAE LEI records | 9,299 |
| LEI holders with a parent — UAE | 3.4% (41/1,200 sampled) |
| LEI holders with a parent — US | 3.7% (44/1,200) |
| LEI holders with a parent — Saudi Arabia | 2.2% (27/1,200) |
| LEI holders with a parent — UK | 1.8% (21/1,200) |

### Parser requirement — non-obvious and load-bearing

`Relationship.Period.N` slots are **unordered**. In the LastDay parent rows, `Period.1` is
`ACCOUNTING_PERIOD` 716 times and `RELATIONSHIP_PERIOD` only 367 times. The relationship
period must be selected by matching `periodType`, never by index.

Positional parsing *works* on roughly a third of rows and silently writes wrong `validFrom`
dates on the rest — corrupting the one thing D4 says cannot be retrofitted. This bug was hit
and corrected during the interview; it is documented here so it is not hit again.

### Open — carried forward

- **Registry coverage is 2–4%, and it is not a regional problem.** Measured per country,
  the share of LEI holders with a discoverable parent is 3.4% (UAE), 3.7% (US), 2.2% (SA),
  1.8% (UK). This closes `PRD.md` open decision #4 and refutes two of its claims at once:
  `PRD.md:250` ("the registry tier is what makes monitoring economically viable") does not
  hold when the cheap path covers a few percent of a book, and the expectation that coverage
  would be "thin for privately held Gulf holding companies" *specifically* is wrong — UAE is
  level with the US. GLEIF Level 2 is sparse everywhere. The beachhead argument survives;
  the economics argument needs rewriting, and sizing a sweep budget on the PRD's assumption
  would be wrong by an order of magnitude. What watches the other ~96% is unresolved.
- **DIFC / ADGM / DFSA terms of use.** Unchanged from `PRD.md:305`, still blocking before any
  non-GLEIF registry adapter is built. GLEIF is unaffected: open licence, express reuse.
- **GLiNER on legal prose.** Unchanged from open decision #1.

---

## D15 — Book shape is measured, not chosen (2026-08-29, UI session)

D13 says ~200 real entities with roles assigned blind. Blind assignment is right and
stays. The size was wrong.

With `E` entities and `M` matters drawn uniformly, the number of entities landing on
**both** sides of the book goes as `M²/E`. Measured:

| Entities | Groups | Matters | First scan |
|---:|---:|---:|---|
| 203 | 7 | 63 | 48 hard / 63 |
| 202 | 57 | 400 | 382 hard / 400 |
| **1,201** | **349** | **120** | **28 hard / 13 possible / 79 clear** |

Two separate errors produced the first two rows. Taking whole groups concentrated 203
entities into 7 groups, so two random parties shared an ultimate parent about a seventh
of the time. Then 400 matters over 202 entities put nearly every entity on both sides.

A firm's book is **larger than its matter count**, and its companies sit in many small
groups rather than a few large ones. So the book leads and the firm follows: cap the
entities taken per group, size the book first, then size the firm against it.

This matters because an over-firing first scan is the alert-fatigue failure `PRD.md`
names as the primary product risk, arriving on the one screen that is supposed to sell
the product.

## D16 — There are no diamonds; D2 is corrected

**Measured:** across all 259,142 ACTIVE ownership edges in the golden copy, **zero
entities have two or more distinct active direct parents.**

D2 describes Marex MENA Ltd and Marex Capital (AD) Ltd as "a real diamond". They are
siblings under one parent — a different and weaker structure. The claim is withdrawn.

Diamonds *do* appear in a rendered tree, by a different mechanism: `childrenOf` returns
both `parent` and `ultimate-parent` edges, so an entity with a published parent and a
register claim about its group head hangs in two places at once. `TreeNode.repeated`
exists for exactly this and is load-bearing.

**Consequence:** the recommendation to render the family tree with React Flow + elkjs
"because naive tree renderers break on the diamonds" rests on a premise that does not
hold. An indented list with CSS connectors is correct and is what shipped.

### D16a — `familyTree` now applies D9a's rule

`ultimateOwner` prefers the published chain and consults an ultimate claim only where
the direct chain runs out. `familyTree` did not, so every entity carrying both edge
kinds rendered twice under the group head. Correct per `repeated`, illegible in
practice. `familyTree` now filters an `ultimate-parent` child when that child has any
published parent of its own. Two regression tests in `graph.test.ts`.

## D17 — The seeded book's own coverage is never a finding

`seed-book.ts` measures register-wide coverage over the whole file: **140,076 of
3,415,815 LEI holders (4.1%)** have any parent edge. This independently reproduces the
sampled figure already recorded above.

The seeded book's own coverage is **100%**, because the book is sampled from groups
that already have edges. It is an artefact of the selection and cannot come out any
other way. It must never be presented as a measured property of the product, and the
UI prints that caveat directly beneath the number.

The 4.1% is the honest figure and remains the product's largest open question: the
registry tier can only ever watch a few percent of a real firm's book.

## D18 — The core carries a per-slice adjacency index

`traversable()` re-filtered the whole relationship array on every `parentsOf`,
`childrenOf` and `ultimateClaimsOf` call, so one hop cost O(edges). A book-wide scan
makes on the order of clients × parties traversals.

| | before | after |
|---|---:|---:|
| `scanBook` — 120 matters over 1,464 edges | 4,284 ms | 1,005 ms |
| `diff` + `groupIntoActions` | 262 ms | 2 ms |

The index is a `WeakMap` keyed to the `GraphSlice`, which is immutable and already the
unit these functions operate on, so it needs no invalidation and dies with the slice.
Behaviour is unchanged; all 138 tests pass untouched.

This does not soften D1. The core still imports nothing framework-specific and still
runs against fixture tables in milliseconds — the index only removes a constant factor
that a 1,464-edge book made visible and a 20-row fixture never could.
