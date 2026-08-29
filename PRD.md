# Adverse — Product Requirements Document

**The firm's relationship graph, kept true.**

Status: Draft v2 · Owner: Ashok Naik · Last updated: 2026-08-29

> **v2 restructure.** The product is continuous monitoring of the firm's book of business. The intake-time conflicts check is the entry point — the thing that gets Adverse installed — not the product. v1 had this the other way round.

---

## Problem Statement

Every law firm has a conflicts process. It runs once, at intake, and then never again.

A conflicts analyst checks a prospective client against the firm's existing book, clears it, and the record is written. From that moment the firm's understanding of who it acts for and against is frozen, while the actual corporate world it describes keeps moving. Companies get acquired. Groups restructure. Subsidiaries are sold and renamed. Parents change.

This produces two distinct failures, and the industry only talks about the first one.

**The intake miss.** A prospective client presents as a clean name with no match in the firm's records, but its ultimate parent is the adverse party in a matter opened eight months ago under a different name, by a different partner, in a different office. The conflict is real and present at intake — it is just three levels up an ownership chain nobody can see, because that chain lives in registry filings and ownership disclosures scattered across the live web, not in the firm's system. Today this is resolved by a paralegal with a browser and two days. It blocks the engagement letter, it is mandatory but unbillable, and under time pressure it still gets missed.

**The standing miss — the one nobody catches.** The firm was genuinely clean at intake. Then, six months later, the client's parent was acquired by the group the firm is suing in another matter. The conflict did not exist when the client was accepted. It exists now. No process at the firm will ever detect it, because the conflicts check is an event that already happened. Firms discover these by accident — in a partners' meeting, from a journalist, or from opposing counsel, which is the worst of the three.

The second failure is larger, older, and entirely unaddressed. A firm with 400 open matters is carrying an unknown number of live conflicts right now, and has no mechanism capable of finding them.

The root cause of both is the same: **a firm's relationship graph is treated as a record to be written, when it is actually a claim about the world that decays continuously.** Keeping it true is not a data entry problem. It is an ongoing live-web research problem, and until recently no firm could staff it.

## Solution

Adverse maintains the firm's corporate relationship graph as a living asset, and watches it for conflicts that appear after intake.

**The product is the watch.**

Once a firm's book of business is loaded, Adverse continuously tracks the corporate ownership structure behind every client, counterparty, and related entity across every open matter. When an ownership chain moves — an acquisition, a restructure, a change of ultimate parent — the affected conflict checks re-run automatically against the new structure. If the change creates a conflict that did not exist yesterday, the firm is told the day it happens, with the corporate action that caused it and the source that evidences it.

The sentence that sells this: *"You have four conflicts in your book right now that were not conflicts when you opened those matters."* No firm can currently answer that question, and every Head of Risk needs to.

**Intake is the entry point.** An analyst pastes a domain. The record materialises in seconds — legal name, jurisdiction, industry classification, registered address, directors, disclosed parent. The existing book is checked immediately, returning `clear`, `possible`, or `hard`. Where the answer is ambiguous, a sandboxed research agent is dispatched with a bounded brief and returns the full ownership chain with a source URL for every fact. The verdict updates in place, visible to every seat at once.

That flow is what a firm buys on day one, because it replaces two days of paralegal work with ninety seconds. But every intake check also *feeds the graph*, which is why the entry point and the product are the same system.

**The graph compounds.** Every family tree established is permanent, reusable inventory. The tenth check into a corporate group is instant and free, because the group is already mapped. Coverage is a visible product property: an analyst sees how much of a check was answered from the firm's own graph versus freshly researched. Adverse gets faster and cheaper the more it is used, and the accumulated map is not something a competitor starting later can buy.

**Evidence is the deliverable.** Lawyers sign their names under these decisions, so a verdict alone is worthless. Every check produces a cited memo: the ownership chain, the source URL behind each link, the research steps taken, and — critically — for a clean verdict, the list of sources searched that found nothing. *"We searched these fourteen sources and found no connection"* is a defensible position. *"We found nothing"* is not.

**Privileged material never leaves the machine.** Documents in a watched local folder are triaged on-device by a local model; party names are extracted and matched against the graph, and document contents never cross the process boundary. Privileged data stays local, public research goes to the sandbox — two different jobs with two different legal constraints.

## User Stories

### Continuous monitoring — the product

1. As a risk officer, I want every entity in our open matters watched continuously for changes in corporate ownership, so that conflicts arising after intake are detected rather than discovered by accident.
2. As a risk officer, I want to be told when a corporate action creates a conflict that did not exist when we opened the matter, so that the firm learns about it from its own system rather than from opposing counsel.
3. As a risk officer, I want to see, on demand, every live conflict currently sitting in our book, so that I can answer the question "what are we carrying right now" without commissioning a review.
4. As a risk officer, I want a newly detected conflict to name the corporate action that caused it, so that I understand what changed rather than just that something did.
5. As a risk officer, I want the date a conflict came into existence recorded separately from the date we detected it, so that the firm's exposure window is explicit.
6. As a risk officer, I want to know how long a conflict went undetected, so that I can judge whether our monitoring cadence is adequate.
7. As a conflicts analyst, I want the ownership chain behind every client and counterparty re-verified on a schedule, so that the graph does not silently decay between intakes.
8. As a conflicts analyst, I want re-verification to update the graph in place with new evidence, so that the record improves over time rather than accumulating stale duplicates.
9. As a conflicts analyst, I want a change to an entity's ultimate parent to trigger an immediate re-check of every matter that entity touches, so that the blast radius of a corporate action is assessed automatically.
10. As a conflicts analyst, I want changes classified as material or immaterial, so that a rebrand or address change does not generate the same noise as an acquisition.
11. As a conflicts analyst, I want immaterial changes recorded but not alerted, so that the history stays complete without the alert channel becoming unusable.
12. As a partner, I want to be told when a company we act against acquires a company we act for, so that I can address it before it becomes a complaint.
13. As a partner, I want monitoring alerts for my own matters only by default, so that I am not buried in firm-wide noise.
14. As a firm administrator, I want to choose which entities are monitored and at what cadence, so that monitoring cost tracks the importance of each relationship.
15. As a firm administrator, I want higher-value or higher-risk matters watched more frequently, so that our attention is allocated by exposure rather than uniformly.
16. As a firm administrator, I want to see monitoring coverage across the book, so that I know which parts are actively watched and which are dark.
17. As a firm administrator, I want an entity to remain monitored after its matter closes for a configurable period, so that post-matter obligations to former clients are still covered.
18. As a risk officer, I want monitoring to continue across former clients where a continuing duty exists, so that the system reflects our actual professional obligations rather than only active billing.
19. As a risk officer, I want to see the monitoring history for any entity as a timeline, so that I can show a regulator that the relationship was under continuous review.
20. As a risk officer, I want a monthly summary of everything that changed in the book, so that monitoring produces a governance artifact and not just alerts.

### Change alerts and triage

21. As a conflicts analyst, I want a newly detected conflict to arrive with the same verdict vocabulary as an intake check, so that I do not have to learn two mental models.
22. As a conflicts analyst, I want each alert to show the graph before and after the change, so that I can see exactly what moved.
23. As a conflicts analyst, I want each alert to carry the source URL evidencing the corporate action, so that I can verify it before escalating.
24. As a conflicts analyst, I want to triage an alert as confirmed, false positive, or needs investigation, so that alerts reach a resolved state rather than accumulating.
25. As a conflicts analyst, I want an alert I marked as a false positive to suppress recurrence for that specific change, so that the same noise does not return next cycle.
26. As a conflicts analyst, I want false positive suppressions to be visible and reversible, so that a suppression cannot silently hide a real conflict later.
27. As a conflicts analyst, I want to escalate an alert directly into a deep investigation, so that an ambiguous change has the same resolution path as an ambiguous intake.
28. As a partner, I want a confirmed conflict on my matter routed to me with the matter reference and the responsible analyst, so that ownership of the response is unambiguous.
29. As a risk officer, I want unresolved alerts to age visibly, so that nothing sits untriaged indefinitely.
30. As a risk officer, I want alert volume tracked over time, so that I can detect the system becoming noisy before analysts start ignoring it.

### Intake and enrichment — the entry point

31. As a conflicts analyst, I want to create a prospective client record by pasting a single domain, so that I do not hand-key details that are already published.
32. As a conflicts analyst, I want the record to populate with logo, description, and registered address in seconds, so that I can confirm I have the right company before going further.
33. As a conflicts analyst, I want the formal legal name resolved separately from the trading name, so that I am matching on the name that appears in filings.
34. As a conflicts analyst, I want jurisdiction of incorporation captured at intake, so that I know which registry and which conduct rules apply.
35. As a conflicts analyst, I want industry classification assigned automatically, so that sector conflict rules and practice-group routing can key off it.
36. As a conflicts analyst, I want any parent the entity discloses on its own site captured immediately, so that the first-pass check has an ownership hint to work with.
37. As a conflicts analyst, I want named directors captured where published, so that individual-level conflicts surface alongside entity-level ones.
38. As a conflicts analyst, I want to see which fields could not be enriched, so that silence is not mistaken for absence.
39. As a conflicts analyst, I want enrichment to return partial results when one source fails, so that a single unreachable page does not block the record.
40. As a conflicts analyst, I want to correct an enriched field by hand and have that correction survive re-enrichment, so that I do not fix the same field repeatedly.
41. As a conflicts analyst, I want a newly created entity enrolled in monitoring automatically, so that today's clean check does not become tomorrow's blind spot.
42. As a conflicts analyst, I want the intake check to run automatically on enrichment, so that I never have to remember to trigger it.

### First-pass conflict check

43. As a conflicts analyst, I want a verdict in under two seconds, so that the check is not what slows intake down.
44. As a conflicts analyst, I want exactly one of clear, possible, or hard, so that there is no ambiguity about what action is permitted.
45. As a conflicts analyst, I want a hard conflict to name the matter, the adverse party, and the lead partner, so that I can escalate to the right person immediately.
46. As a conflicts analyst, I want a possible conflict to tell me why — name similarity, shared parent, shared director — so that I know what an investigation needs to resolve.
47. As a conflicts analyst, I want matching to survive legal-suffix variation, so that an entity recorded as an FZE in one place and an LLC in another is not treated as two companies.
48. As a conflicts analyst, I want matching to tolerate transliteration variance in Arabic-origin names, so that our regional book does not silently under-match.
49. As a conflicts analyst, I want the check to consider known graph relatives, not just the entity in front of me, so that a known subsidiary of an adverse party is caught on the first pass.
50. As a conflicts analyst, I want to see how close each near-match was, so that I can exercise judgement rather than defer to an invisible threshold.
51. As a conflicts analyst, I want to clear a possible conflict with a written reason, so that the next analyst does not redo the same work.
52. As a conflicts analyst, I want a cleared match to stay cleared unless new evidence arrives, so that resolved noise does not resurface every cycle.
53. As a risk officer, I want matching thresholds configurable and version-recorded, so that a regulator can see how our standard has moved.
54. As a partner, I want to check a prospect before I pitch, so that I do not spend business development effort on work we cannot accept.
55. As a general counsel, I want to run the same check on a prospective vendor, so that the tool serves supplier intake as well as matters.

### Deep investigation

56. As a conflicts analyst, I want to escalate an ambiguous verdict to a deep investigation in one click, so that the hard case has an obvious next step.
57. As a conflicts analyst, I want the investigation to establish immediate parent, ultimate parent, subsidiaries, and directors, so that I am not left with a partial answer.
58. As a conflicts analyst, I want every discovered fact to carry a source URL, so that I can verify it and defend it if challenged.
59. As a conflicts analyst, I want to watch the investigation's steps as it works, so that I can see it is progressing rather than hung.
60. As a conflicts analyst, I want the conflict check to re-run automatically when the investigation returns, so that I cannot forget to re-trigger it.
61. As a conflicts analyst, I want the verdict to update in place with an explanation of what changed it, so that I can see which discovered relationship caused the flip.
62. As a conflicts analyst, I want the investigation's own confidence reported, so that I treat a thin family tree differently from a well-sourced one.
63. As a conflicts analyst, I want an inconclusive investigation to say so explicitly, so that an empty result is never read as a clean result.
64. As a conflicts analyst, I want the investigation's notes on what it could not determine, so that I know where to pick up manually.
65. As a conflicts analyst, I want to cancel a running investigation, so that I can stop work I no longer need before it spends further budget.
66. As a conflicts analyst, I want to re-run an investigation with a note about what the last run missed, so that a retry is better directed than a blind repeat.
67. As a risk officer, I want investigations restricted to public sources with no authenticated access, so that the firm never has an agent logging into a system on its behalf.
68. As a risk officer, I want a hard spend cap enforced before dispatch, so that no single run can consume unbounded budget.

### Evidence, trace, and defensibility

69. As a conflicts analyst, I want a cited memo generated from every completed check, so that the deliverable is something a partner can sign and file.
70. As a partner, I want the memo to state the conclusion, the ownership chain, and the evidence for each link, so that I can rely on it without redoing the work.
71. As a conflicts analyst, I want the research steps recorded and readable, so that the conclusion is explainable rather than asserted.
72. As a conflicts analyst, I want a clean verdict to list the sources that were searched and found nothing, so that absence is documented rather than assumed.
73. As a risk officer, I want documented absence treated as a first-class result, so that a clean check is as defensible as a positive finding.
74. As a risk officer, I want source pages snapshotted at the moment of discovery, so that evidence for a past decision survives the page changing or disappearing.
75. As a risk officer, I want to reconstruct the graph as it stood on any past date, so that a decision can be judged on the information available at the time.
76. As a risk officer, I want an immutable record of who cleared a conflict and on what basis, so that every clearance has a named owner.
77. As a risk officer, I want every automated action logged as thoroughly as a human one, so that agent activity is fully auditable.
78. As a risk officer, I want a matter's complete conflicts history exportable as a single document, so that it can go to a regulator without manual assembly.
79. As a partner, I want to see which facts came from firm knowledge versus web research, so that I can weigh them differently.
80. As a conflicts analyst, I want to dispute a discovered relationship, so that a wrong edge is removed and stops producing false verdicts.

### Coverage, cost, and compounding

81. As a conflicts analyst, I want to see how much of a check was answered from our existing graph versus freshly researched, so that I understand where the answer came from.
82. As a conflicts analyst, I want checks into an already-mapped corporate group to return instantly, so that repeat work is not repeated.
83. As a firm administrator, I want graph coverage tracked over time, so that I can see the asset we are accumulating.
84. As a firm administrator, I want research cost per check reported, so that I can see it falling as coverage grows.
85. As a firm administrator, I want spend visible per investigation and in aggregate, so that I can forecast cost at our volume.
86. As a firm administrator, I want an alert when spend crosses a threshold, so that a misconfiguration does not quietly drain the account.
87. As a firm administrator, I want capped investigations distinguished from failed ones, so that I know when a family tree is incomplete rather than wrong.
88. As a risk officer, I want monitoring cost projected before I enable it for a set of entities, so that coverage decisions are made with the price visible.

### Entity graph and family tree

89. As a conflicts analyst, I want an entity's family tree shown as a diagram, so that I grasp the structure faster than by reading a list.
90. As a conflicts analyst, I want each edge to show its source and how it was discovered, so that I can weigh self-disclosure differently from a filing.
91. As a conflicts analyst, I want to walk up to the ultimate parent and back down through siblings, so that I can explore the group rather than one line.
92. As a conflicts analyst, I want every matter the firm holds against any entity in a group, so that I can assess group-level exposure.
93. As a conflicts analyst, I want conflicting parent claims from two sources shown side by side, so that I adjudicate rather than have the system pick silently.
94. As a conflicts analyst, I want circular ownership structures to render without breaking, so that unusual but legitimate structures stay readable.
95. As a conflicts analyst, I want to add a relationship manually with my own source, so that I can record what I confirmed by phone or from a document.
96. As a conflicts analyst, I want to see when each relationship was last confirmed, so that I can judge whether an ownership fact still holds.
97. As a conflicts analyst, I want to see an entity's ownership history, not just its current parent, so that I can understand how the structure evolved.
98. As a risk officer, I want low-confidence edges excluded from automatic hard verdicts, so that thin evidence cannot block a client on its own.

### Real-time collaboration

99. As a conflicts analyst, I want colleagues to see a verdict change the moment it happens, so that two people do not investigate the same entity in parallel.
100. As a conflicts analyst, I want to see that a colleague already has an investigation running, so that I do not duplicate the spend.
101. As a partner, I want to see the current state of intake for my prospect without asking anyone, so that I can answer the client's question myself.
102. As a partner, I want to register interest in a prospect before pitching, so that another office taking an adverse matter flags the collision to both of us.
103. As a risk officer, I want a live firm-wide view of open possible conflicts, so that I can see what is unresolved without requesting a report.

### Privileged document triage

104. As a conflicts analyst, I want documents placed in a watched local folder triaged automatically, so that I upload nothing manually.
105. As a conflicts analyst, I want party names extracted on my own machine, so that privileged content never leaves it.
106. As a conflicts analyst, I want extracted names matched against the graph, so that a document reveals conflicts the intake form did not.
107. As a conflicts analyst, I want only names — never document text — to reach the server, so that the boundary is structural rather than a policy promise.
108. As a conflicts analyst, I want to see exactly what was extracted before matching, so that I can confirm the boundary is respected.
109. As a risk officer, I want the local tier to fail closed when the local model is unavailable, so that documents are never silently sent elsewhere.
110. As a risk officer, I want a plain statement of what crosses the machine boundary, so that I can put it in front of a client or regulator.

### Onboarding the book of business

111. As a firm administrator, I want to bulk-import our existing matters and parties, so that the graph has something to watch from day one.
112. As a firm administrator, I want import to enrich and map every entity's ownership chain in the background, so that initial coverage is built without manual effort.
113. As a firm administrator, I want import to report which entities failed and why, so that I can triage gaps rather than discover them during a live check.
114. As a firm administrator, I want the first full pass across the book to surface conflicts that already exist today, so that the product proves its value during onboarding.
115. As a risk officer, I want the onboarding scan to produce a baseline report of current exposure, so that everything found afterwards is measurably new.

### Registry and authoritative sources

116. As a conflicts analyst, I want facts sourced from an official register marked as such, so that I can weigh them above information scraped from a company's own website.
117. As a conflicts analyst, I want the ownership chain to be built from official registers wherever they cover the entity, so that the strongest available evidence is used by default rather than as a fallback.
118. As a conflicts analyst, I want to see which links in a chain rest on a register and which rest on inference, so that I know where the chain is weakest before I rely on it.
119. As a partner, I want the memo to cite official registers where they were the source, so that the firm's position is as defensible as the underlying evidence allows.
120. As a risk officer, I want a conflicting claim from a lower-authority source recorded alongside the registry fact rather than discarded, so that disagreement between sources is visible rather than resolved silently.
121. As a risk officer, I want ownership changes published by an official register detected from its change feed, so that the most reliable changes are also the fastest ones we learn about.
122. As a firm administrator, I want to see what share of our book is covered by official registers, so that I know how much of our monitoring rests on authoritative data versus research.
123. As a risk officer, I want the product to state plainly that it maps corporate ownership and not natural-person beneficial ownership, so that nobody at the firm relies on it for something it cannot do.
124. As a risk officer, I want to know how Adverse obtains its registry data and under what terms, so that I can answer that question during procurement and internal audit.

## Implementation Decisions

### The architectural consequence of monitoring

Making monitoring the product forces one structural change over v1: **the entity graph becomes temporal.**

Detecting change requires knowing what the graph asserted yesterday, not just what it asserts now. Relationships therefore carry validity ranges rather than a single confirmation timestamp, and are never destructively updated — a superseded relationship is closed off, not deleted. Every assertion the graph has ever made remains reconstructable.

This single decision serves three requirements at once: change detection, the audit obligation to show what the firm knew on a given date, and the ownership-history view. It is the most important design commitment in this document, and it is very expensive to retrofit — it must be in place before any entity is written.

### Tier assignment

Four tiers, assigned by what the work structurally requires — not by preference or cost. They are consulted in strict order of authority: a fact from an official register outranks a fact scraped from a company's own website, which outranks a fact an agent inferred from research.

| Tier | Responsibility | Why it must be this tier |
|---|---|---|
| **Registry** (GLEIF, DIFC, ADGM, DFSA) | "What does the official record say?" | Authoritative, structured, and effectively free. Always consulted first; a registry source URL is worth more in a signed memo than any other evidence. |
| **Perception** (Context.dev) | "What does this page say, as structured data?" | Fast and cheap, no sandbox. The right tool for high-frequency monitoring sweeps. |
| **Investigation** (Devin, headless) | "Go find out." | Needs a browser, a filesystem, and code execution across many steps with retained state. Reserved for ambiguity, because it is the expensive tier. |
| **Memory** (Convex) | The firm's temporal graph, reactive across every seat | Durable across long-running investigations and scheduled sweeps; reactive so verdict changes propagate without polling. |
| **Local** (Electron + on-device model) | Privileged document triage | Structurally cannot use the sandbox tier — privileged content must not leave the machine. |

The economics of monitoring depend on this ordering. For entities covered by an official register, a sweep is a delta-feed read at near-zero cost. Beyond registry coverage, sweeping is only viable at perception-tier cost, and the investigation tier is invoked solely when a sweep detects material ambiguity. Context.dev is additionally available to the investigation tier as an MCP tool, so agent page reads stay structured and cheap.

The registry tier is what makes monitoring economically viable at all. Without it, watching a book of several hundred entities means re-researching each one on a cadence. With it, a large share of the book is watched by processing a published change feed.

### Data sources

Research current as of August 2026. Field-level detail for the DIFC and ADGM registers is drawn from secondary sources — the DIFC register page returns HTTP 403 to automated requests, which is itself a finding — and should be confirmed against the live registers before the registry adapter is built.

| Source | Coverage | Access | Value here |
|---|---|---|---|
| **GLEIF Level 2 ("who owns whom")** | Any entity whose parent also holds an LEI, globally | Free, openly licensed. REST API **and** bulk concatenated / golden-copy files **with delta files** | Direct and ultimate parent, authoritatively, at near-zero marginal cost. Directly answers the core question of this product. |
| **DIFC Public Register** | ~4,300+ active DIFC entities | Free public search by legal name or registration number. No API, no bulk export. Bot-protected | Status, registered address, directors, shareholders, regulated/non-regulated flag |
| **ADGM Public Register** | ADGM companies, partnerships, foundations | Free public search. No documented API | Name, number, incorporation date, address, directors and officers, shareholders where applicable — **and a record of changes over time** |
| **DFSA Public Register** | DFSA-authorised firms, individuals, funds, DNFBPs, auditors | Free public search. No documented API | Licence permissions and restrictions, including entities *formerly* licensed |

**GLEIF is the highest-leverage integration in this document.** It is the only source that publishes ownership relationships as an open, structured, licence-free dataset with a change feed. Two consequences:

- **Onboarding.** A bulk ingest establishes parent and ultimate-parent links across the covered portion of a firm's book before a single agent session is dispatched, giving the graph real coverage on day one.
- **Monitoring.** The delta files are an ownership change stream. For LEI-covered entities, detecting a change of ultimate parent costs the price of processing a daily delta — not the price of re-researching the entity. This is the cheapest monitoring input available and it should be the default path, with sweeps as the fallback for entities outside LEI coverage.

Coverage skews to financial institutions and listed groups, and is expected to be thin for privately held Gulf holding companies. **Measured LEI coverage against a real book of business is a prerequisite** before sizing the sweep budget, because it determines what proportion of monitoring runs on the cheap path.

**ADGM's change history** is a second-order gift: because the register records changes in directors, shareholders, and legal status over time, it can backfill the temporal graph with real historical assertions rather than starting every entity's timeline at first contact.

#### What the public record cannot give us

**Ultimate beneficial ownership is closed.** The DIFC UBO register is confidential by regulation. It is filed with the Registrar and held for anti-money-laundering, sanctions, and terrorism-financing purposes; registered persons are prohibited from disclosing it except as the regulations permit or with the beneficial owner's consent.

Adverse therefore maps **corporate ownership chains — entity to entity**. It does not and cannot establish natural-person beneficial ownership from public sources in this jurisdiction. This must be stated plainly in the product, in the memo, and in any sales material. Promising a UBO layer the data cannot support would be a defect in a compliance product, not a marketing overreach.

This is a smaller limitation than it first appears: conflicts of interest follow corporate control chains, and the corporate layer is the layer that determines whether a firm can act. But the boundary must be explicit rather than discovered by a customer.

#### Access legitimacy — a blocking question

Neither DIFC nor DFSA publishes an API, and the DIFC register actively blocks automated requests. Scheduled automated retrieval against these registers must be checked against each register's terms of use **before the registry adapter is built**.

This is not a technical detail to be resolved later. Adverse is a compliance product sold to a Head of Risk, and how it acquires its data is something that buyer will ask about during procurement. A conflicts tool that obtains its evidence in breach of a registry's terms has a defect that no amount of accuracy compensates for. Where terms prohibit automated access, the options are a licensed commercial feed, an official data agreement, or analyst-initiated lookup rather than scheduled sweeps — and that choice changes the cost model, so it needs deciding early.

GLEIF carries no such question: it is published under an open licence expressly for reuse, which is a further argument for leaning on it as the primary registry source.

### Technology stack

| Layer | Choice | Rationale |
|---|---|---|
| Language | TypeScript, strict | Effectively forced by Convex, and shared types across backend, web, and desktop are what keep the graph contracts honest. |
| Backend, database, orchestration | Convex | Reactive queries, durable workflows, HTTP actions, scheduled functions, and vector search in one platform. The multi-seat live verdict comes free. |
| Registry tier | GLEIF API plus bulk golden-copy and delta files; adapters for DIFC / ADGM / DFSA public registers subject to terms review | Open, authoritative, licence-free ownership data with a change feed. The delta feed is ingested on a schedule and is the primary monitoring input. |
| Perception tier | Context.dev | Brand retrieval, industry classification, schema-driven extraction, scrape-to-markdown, sitemap crawl. Also exposed to the investigation tier as an MCP tool. |
| Investigation tier | Devin, headless, via API | Multi-step sandboxed research with retained state. Dispatched with a pinned playbook, never used to build the product itself. |
| Frontend | React + Vite | Same bundle serves web and the desktop shell. |
| UI | Tailwind CSS + shadcn/ui | Dense, table-heavy compliance UI; component ownership rather than a dependency. |
| Graph visualisation | React Flow (`@xyflow/react`) + elkjs layout | Ownership structures are DAGs with diamonds and occasional cycles. elkjs handles layered hierarchical layout; naive tree renderers break on diamonds. |
| Name matching primitives | Jaro-Winkler / Levenshtein implementation plus a hand-built romanisation table | Off-the-shelf transliteration libraries do not handle Gulf corporate naming. The Arabic-origin mapping table is bespoke work, not a library choice. |
| Embeddings | Voyage (`voyage-3-lite`), stored in Convex vector index | Cheap enough to embed the whole book. Used strictly for **candidate generation** — never for the verdict. |
| Desktop shell | Electron + Vite dev server | Hosts the local tier. Dev-mode first; packaging is a distribution concern, not a product one. |
| On-device extraction | GLiNER for party-name extraction, Ollama as fallback for harder documents | GLiNER is a small purpose-built zero-shot NER model — far better suited to "extract party names" than a general 8B instruct model, and small enough to ship. Ollama covers documents where structure matters. |
| Document parsing (local) | pdfjs for PDF, mammoth for Word | Runs in the desktop process; no document bytes leave the machine. |
| Source snapshots | Single-file HTML capture stored in Convex file storage | Evidence must outlive the page it came from. |
| Memo rendering | `@react-pdf/renderer` | The memo is structured data, not a styled web page. Deterministic output matters when a partner signs it. |
| Testing | Vitest for the pure core, `convex-test` for backend functions | Pure modules need no infrastructure to test; that is the point of the design. |
| Repository | pnpm workspaces | Four packages: a framework-free **core**, the **Convex backend**, the **web** app, and the **desktop** shell. |
| Auth (deferred) | WorkOS | Law firms need enterprise SSO and directory sync from day one of a real deployment. Deferred, but the intended target. |
| Hosting | Convex for backend; Cloudflare Pages or Vercel for the web client | Backend hosting is the platform's job. |
| Observability | Sentry, plus Convex function logs | Agent activity needs the same error surface as human-triggered code. |

**The core package is the load-bearing decision.** Entity Resolver, Conflict Engine, Change Detector, and Coverage Planner are pure TypeScript with no imports from Convex, React, or any provider SDK. They are consumed by the Convex backend and, where relevant, by the desktop shell, and they are tested with plain Vitest against fixture tables — no database, no network, no mocks. Every accuracy- and cost-critical decision in the product lives in code that can be tested in milliseconds. If a provider is swapped later, none of this moves.

**Embeddings never decide anything.** Vector search over entity embeddings exists only to narrow thousands of parties down to a handful of candidates. The Entity Resolver then scores those candidates deterministically, and the Conflict Engine renders the verdict. A verdict must never depend on a similarity score the firm cannot inspect or reproduce — that is a defensibility requirement, not a performance preference.

### Open technology decisions

These are genuinely unresolved and should be closed before the relevant module is built:

1. **Local model choice for document triage.** GLiNER is the recommendation, but it needs validation against real engagement letters and pleadings before the desktop tier is committed. If extraction quality is poor on legal prose, this becomes an Ollama-hosted instruct model and the hardware requirement rises.
2. **Snapshot storage growth.** Single-file HTML capture per source, per discovery, across a monitored book will grow steadily. Retention policy and storage tier need deciding before monitoring runs at scale.
3. **Registry terms of use — blocking.** Whether scheduled automated retrieval is permitted against the DIFC and ADGM public registers must be answered before the Registry Adapter is built, because the answer determines whether those sources are a sweep input, a licensed feed, or an analyst-initiated lookup only. GLEIF is unaffected.
4. **Measured LEI coverage.** What proportion of a real book of business is covered by GLEIF Level 2 relationships is unknown and decides how much monitoring runs on the cheap path. Measure before sizing any sweep budget.
5. **Sweep concurrency limits.** How many entities can be re-verified in parallel without hitting perception-tier rate limits is unknown until measured, and it constrains the Monitoring Scheduler's plan sizing.

### Modules

Eleven modules. The accuracy- and cost-critical logic is deliberately pulled into pure, network-free units.

**1. Entity Resolver** *(pure)*
`normalize(rawName) → CanonicalName`, `score(a, b) → confidence`. Legal-suffix stripping, transliteration handling, abbreviation folding. Kept standalone because name matching is where accuracy actually lives and it has the largest fixture surface in the system.

**2. Enrichment**
`enrich(domain) → EnrichedEntity`. Wraps three parallel perception-tier calls plus partial-failure policy, retry, credit accounting, and normalization. Partial failure returns partial data with per-field provenance; a failed sub-call never fails the enrichment.

**3. Temporal Entity Graph**
`assert(relationship, validFrom, source)`, `supersede(relationshipId, validTo)`, `asOf(entityId, date) → GraphSlice`, `familyTree(entityId) → Tree`, `relatedEntities(entityId) → EntityId[]`, `history(entityId) → Timeline`.
Owns transitive traversal, cycle safety, deduplication, and provenance merging when sources conflict. Conflicting claims are retained side by side, never silently resolved. Nothing is destructively updated.

**4. Conflict Engine** *(pure)*
`check(entity, candidateParties, graphSlice) → Verdict`. Returns `clear` / `possible` / `hard`, matched party identifiers, and human-readable reasoning. Performs no retrieval — candidate generation happens outside and is passed in, which is what makes it exhaustively testable. Low-confidence edges yield `possible`, never an automatic `hard`.

**5. Change Detector** *(pure)* — **the module the product rests on**
`diff(graphSliceBefore, graphSliceAfter) → ChangeSet`, `classify(change) → material | immaterial`.
Determines what actually moved between two states of an entity's ownership and whether it matters. Materiality is the whole game: a rebrand, an address correction, or a director rotation is immaterial; a change of immediate or ultimate parent, a new controlling shareholder, or a merger is material and triggers re-checks and alerts.

This module decides whether an alert fires. Too sensitive and analysts stop reading alerts, which silently destroys the product; too conservative and it misses the conflict it exists to catch. It is pure, it takes two graph slices and returns a classified change set, and it is the single most important thing to test in the codebase.

**6. Monitoring Scheduler**
`plan(entities, budget) → SweepPlan`, `due(now) → EntityId[]`.
Decides which entities are swept, when, and at what depth, given a cost budget. Cadence is driven by exposure — matter value, adverse-party status, and volatility of the entity's sector — not applied uniformly. Produces a projected cost before a sweep runs.

**7. Coverage Planner** *(pure)*
`plan(entity, existingGraph) → ResearchPlan`.
Decides what a check can answer from the graph the firm already owns versus what genuinely needs fresh research, and reports the split. This is the module that makes the tenth check into a group instant, and it is the mechanism behind the cost curve. Being pure and network-free, its decisions are fully testable.

**8. Investigation Dispatch**
`dispatch(entity, brief) → SessionId`, `ingest(payload) → Relationship[]`.
Owns brief templating from a pinned playbook so sessions behave identically, spend-cap enforcement *before* the first call, structured-output validation, and callback authentication. Malformed or unauthenticated payloads are rejected without touching the graph. Duplicate callbacks are idempotent.

**9. Evidence & Trace**
`record(step, source)`, `recordAbsence(sourcesSearched, query)`, `snapshot(url) → SnapshotRef`, `memo(checkId) → Memo`.
Records every research step with its citation, snapshots source pages at discovery so evidence survives page decay, records documented absence for clean verdicts, and renders the signed memo. This module is what makes a verdict defensible rather than merely correct.

**10. Investigation Orchestrator**
Durable workflow: plan coverage → dispatch → await → validate → assert into graph → diff → re-check → publish. Deliberately thin; it coordinates the modules above and holds no logic of its own, because durability and retry belong to the platform.

**11. Local Triage**
`triage(filePath) → ExtractedParty[]`. Runs entirely on-device, emits only names. The invariant — document content never crosses the process boundary — is structural: this module has no network client capable of sending document text. Fails closed if the local model is unavailable, surfacing an error rather than falling back to a remote path.

**12. Registry Adapter**
`lookup(entity) → RegistryFacts`, `ingestDelta(feed) → ChangeSet`.

Normalises heterogeneous official sources — GLEIF Level 2 records, and register lookups where terms permit — into the same relationship shape the rest of the system uses, tagged with source authority. Also consumes the GLEIF delta feed on a schedule and emits change sets directly into the monitoring path, bypassing sweeps entirely for covered entities.

Resolution order is fixed and belongs to this module's contract: registry first, then perception, then investigation. A registry fact is never overwritten by a lower-authority source; a conflicting lower-authority claim is recorded alongside it and surfaced, never silently applied.

### Data model

| Collection | Fields |
|---|---|
| **entities** | domain, legalName, displayName, logoUrl, naics, sic, jurisdiction, address, enrichedAt, embedding, fieldProvenance, monitoringTier, leiCode, registryIds |
| **relationships** | fromEntityId, toEntityId, kind (parent / subsidiary / director / shareholder), sourceUrl, snapshotRef, discoveredBy (registry / context / devin / human), sourceAuthority (registry / published / inferred), confidence, validFrom, validTo, supersededBy, disputed |
| **matters** | ref, name, openedAt, closedAt, leadPartner, status, riskTier |
| **parties** | matterId, entityId, role (client / adverse / related), addedAt |
| **conflictChecks** | entityId, status, matchedPartyIds, reasoning, checkedAt, thresholdVersion, trigger (intake / sweep / investigation / manual), coverageRatio |
| **changeEvents** | entityId, changeSet, materiality, detectedAt, occurredAt, sourceUrl, sweepId |
| **alerts** | changeEventId, affectedMatterIds, verdictBefore, verdictAfter, state (open / confirmed / false-positive / investigating), triagedBy, triagedAt |
| **sweeps** | plannedAt, entityIds, projectedCost, actualCost, completedAt |
| **investigations** | entityId, sessionId, state, spend, startedAt, completedAt, result, cappedAt |
| **evidence** | checkId, steps, sourcesSearched, absenceRecorded, snapshotRefs |
| **clearances** | conflictCheckId, clearedBy, reason, clearedAt, suppressionScope |
| **auditLog** | actor (human / agent), action, subjectId, payload, occurredAt |

Indexes: vector index on entity embeddings for candidate generation; lookup by domain on entities; by matter on parties; by entity and validity range on relationships; by state and age on alerts.

`leiCode` and `registryIds` are what make registry lookups and delta matching possible without re-resolving names on every read; they are the entity's identity in each official source.

`sourceAuthority` is distinct from `confidence`. Confidence expresses how sure a source is; authority expresses how much the source's word is worth. A registry assertion is high-authority even when the underlying record is old, and an agent's finding is low-authority even when the agent is certain. Verdicts and memos weigh both.

`occurredAt` versus `detectedAt` on change events is deliberate — the gap between them is the firm's exposure window, and it is a metric the product reports on rather than an implementation detail.

### Investigation result contract

| Field | Type | Notes |
|---|---|---|
| entity | legalName, jurisdiction | Echoed for correlation |
| immediateParent | name, sourceUrl, or null | Null means "not found", never "none exists" |
| ultimateParent | name, sourceUrl, or null | Same |
| subsidiaries | array of name + sourceUrl | May be empty |
| directors | array of name + sourceUrl | May be empty |
| sourcesSearched | array of URL + outcome | Required — this is what makes a clean result defensible |
| confidence | high / medium / low | Gates whether findings can produce a hard verdict |
| notes | text | What could not be determined, and why |

`sourcesSearched` is a v2 addition and is mandatory. Without it a negative finding cannot be distinguished from a shallow search, and documented absence is a stated product requirement.

The brief is bounded and pinned: establish the corporate ownership structure for the named entity; identify immediate parent, ultimate parent, subsidiaries, and directors; every fact requires a source URL; record every source consulted including those that yielded nothing; public sources only; never authenticate into any system; stop at the spend cap.

### Cost control

Spend caps are enforced by Dispatch before the first call of a session, not monitored afterwards. A capped session terminates and is recorded as `capped` — distinct from `failed` — because a truncated family tree is incomplete rather than wrong, and downstream verdicts must know the difference.

Monitoring runs at perception-tier cost by design. A sweep re-verifies ownership claims cheaply and escalates to the investigation tier only where the Change Detector flags material ambiguity. Sweep plans carry a projected cost that is visible before they run.

## Testing Decisions

### What makes a good test here

Tests assert on external behavior — the observable contract of a module — never on how it reaches its answer. A test should survive a complete rewrite of a module's internals as long as its interface holds.

- Assert the verdict produced for given inputs, not which internal comparison ran or in what order.
- Assert that a malformed payload is rejected and the graph is unchanged, not which validation branch fired.
- Never assert on call counts, private helpers, or intermediate state.
- Prefer table-driven tests with named fixture cases, so a failure names the scenario rather than a line number.
- Every case derived from a real-world miss carries a comment naming the pattern that produced it. Regression cases are documentation.

Network-touching modules are tested against recorded fixtures, never live providers. A suite that requires network access or spends budget is not run often enough to be useful.

### Modules under test

**Entity Resolver** *(pure)*
- Legal-suffix equivalence across LLC / FZE / FZ-LLC / Ltd / Limited / Holdings / Group / PJSC / LLP.
- Transliteration and spelling variance in Arabic-origin names.
- Abbreviation and initialism handling.
- Negative cases: genuinely distinct companies with similar names must not match. Under-matching and over-matching are weighted equally in the fixture table.
- Score monotonicity: a strictly closer pair never scores lower than a more distant one.

**Conflict Engine** *(pure)*
- Each of the three verdicts from unambiguous inputs.
- Parent-hint escalation: no direct match plus a disclosed parent matching an adverse party yields `possible`, not `clear`.
- A high-confidence graph relationship to an adverse party yields `hard`; the same relationship at low confidence yields `possible`.
- A previously cleared match does not re-raise absent new evidence.
- Reasoning text present and non-empty on every non-clear verdict.
- Threshold boundary cases either side of the configured cutoff.

**Change Detector** *(pure)* — **added in v2; the highest-stakes suite in the codebase**
- A change of immediate parent is material; a change of registered address is not.
- A change of ultimate parent is material even when the immediate parent is unchanged.
- A legal-name change that the Resolver canonicalises to the same entity is immaterial, not a new entity.
- A new controlling shareholder is material; a director rotation is not.
- No change between identical slices produces an empty change set — the idle case must be genuinely silent, because a sweep that alerts on nothing destroys trust in every other alert.
- A relationship superseded and re-asserted with the same value produces no material change.
- Changes arriving out of chronological order are ordered by `occurredAt`, not ingest order.
- Confidence changing on an existing edge without the relationship changing is immaterial.

The false-positive cases matter more than the true-positive ones here. An over-firing detector trains analysts to ignore alerts, which fails silently and is unrecoverable — the product looks alive while delivering nothing. The fixture table must be weighted accordingly.

**Coverage Planner** *(pure)* — **added in v2**
- An entity in a fully mapped group requires no fresh research.
- An entity with a stale ownership claim is re-researched despite being present in the graph.
- Partial coverage produces a plan covering only the gap.
- The reported coverage ratio matches the plan actually produced.
- A disputed edge is not counted as coverage.

**Investigation Dispatch**
- Well-formed payloads produce the expected relationship set.
- Malformed, partial, and wrong-shaped payloads are rejected with the graph untouched.
- Unauthenticated callbacks are rejected.
- The spend cap is enforced before any call — a dispatch with the cap exhausted never reaches the provider.
- A capped session is recorded as `capped`, distinctly from `failed`.
- Duplicate callbacks for one session are idempotent.
- A payload missing `sourcesSearched` is rejected.

**Temporal Entity Graph**
- `familyTree` over cycles terminates and returns a readable structure.
- Diamond ownership does not duplicate nodes.
- Conflicting parent claims from two sources are both retained and surfaced.
- `relatedEntities` returns the full transitive set without infinite recursion.
- Human-sourced edges remain distinguishable from agent-discovered ones after a round trip.
- A disputed edge is excluded from traversal results used for verdicts.
- `asOf` reconstructs a past state correctly, excluding relationships asserted afterwards.
- Superseding a relationship preserves the prior assertion rather than deleting it.
- An entity with no history returns an empty timeline rather than an error.
- **Source authority precedence:** a registry assertion is not overwritten by a conflicting perception- or investigation-sourced claim; both are retained and the registry value is the one traversal returns.
- A lower-authority claim conflicting with a registry fact is surfaced as a conflict rather than discarded.
- A registry delta superseding an earlier registry assertion supersedes cleanly, preserving the prior assertion.

Enrichment, the Monitoring Scheduler, the Orchestrator, and Local Triage are not unit-tested in the first phase. Enrichment is a thin provider wrapper; the Scheduler's behaviour is policy that will change faster than tests can track; the Orchestrator is thin coordination whose durability belongs to the platform. Local Triage gets one integration check asserting the confidentiality invariant: no document text is emitted from the process under any input.

### Prior art

None. This is a greenfield codebase, so these tests establish the convention rather than following one. The standard set here — pure modules tested exhaustively with table-driven fixtures, I/O modules tested against recorded responses, no assertions on internals — is what later modules should match.

## Out of Scope

- **Billing and time tracking.** Adverse is a conflicts and relationship system.
- **Document management.** The local tier reads a watched folder; it does not store, version, or manage documents.
- **Email and calendar sync.**
- **Workflow builder.** No configurable rule engines or user-authored automation graphs.
- **Mobile.** Desktop and web only.
- **Multi-firm tenancy** in the first phase. Single firm, single graph.
- **Real authentication and role-based permissions** in the first phase — deferred, but required before any external user touches the system.
- **Business development / pipeline features.** The graph identifies the parent and siblings of every client, which is a warm pipeline and a real expansion path. It is deliberately not in this phase: it targets a different buyer and would dilute the risk-and-compliance positioning before that positioning is established.
- **Lateral hire clearance.** Checking an incoming partner's entire client history against the firm's book uses this exact engine and is a strong second product. Not now.
- **Automated conflict waivers.** The system produces verdicts and evidence. Deciding to act despite a conflict carries professional liability and will not be automated.
- **Natural-person beneficial ownership.** The DIFC UBO register is confidential by regulation and cannot be read from public sources. Adverse maps corporate ownership chains — entity to entity — and this boundary is stated in the product and in every memo rather than left implicit.
- **Authenticated access to registries or paid data sources.** Public sources only; the agent never logs into any system. Licensed registry data may be a later commercial decision, not this architecture.
- **Jurisdiction-specific conduct rule engines.** The product surfaces relationships and evidence; it does not opine on whether a conflict is permissible under a given bar's rules.

## Further Notes

**Positioning.** The intake check is the wedge; monitoring is the product. Firms buy the check because it replaces two days of paralegal work with ninety seconds — an immediate, legible saving. They keep paying because of the watch, which is the only thing that addresses the failure they currently cannot see. Lead with the check in a demo, lead with the watch in a renewal.

**Pricing consequence.** Monitoring converts this from a per-check tool into a subscription. The unit sold is not two hundred checks a year, it is continuous coverage of a book of business — priced by entities watched and cadence, which grows naturally with the firm.

**The moat.** Every family tree established is permanent, reusable inventory. After a few hundred checks the accumulated map of a jurisdiction's corporate landscape is something a competitor starting later cannot buy, and coverage should therefore be tracked and reported as a first-class product metric rather than an internal statistic. Cost per check falling over time is a sales argument, not just an efficiency gain.

**Buyer.** The economic buyer is the firm COO or Head of Risk and Compliance; the budget line is risk and compliance, not IT — a budget that exists and is actively defended. The daily user is the intake or conflicts analyst. Sell to risk, delight intake.

**Beachhead.** DIFC and ADGM firms: dense corporate structures, multi-jurisdiction groups, active regulators, and a concentration of the multi-layered ownership chains that make manual conflicts work fail. It is also where transliteration-driven under-matching is worst, which makes the Entity Resolver a differentiator rather than plumbing.

**Onboarding is the proof.** The first full pass across a new firm's book will surface conflicts that already exist and were never detected. That is the strongest demonstration the product has, it happens before the customer has paid for a full year, and it should be designed as a deliberate deliverable — a baseline exposure report — rather than a side effect of import.

**Sequencing.** Build inward-out: Entity Resolver, then the Temporal Graph, then the Conflict Engine against seeded data, then the Change Detector, then Enrichment and sweeps, then Dispatch and the Orchestrator, then Evidence and memos, then the local tier. The graph must be temporal from the first write. A research agent writing into a graph with broken matching produces confident wrong answers, which is worse than no answer.

**Seed data quality is a feature.** The system cannot be evaluated without a realistic book containing at least one genuine multi-level ownership chain where the conflict is visible only two or three levels up — and, for monitoring, at least one chain that *changes* during the test window. Building that is real work with real deadlines, not setup.

**Registry-first is a defensibility argument, not just a cost one.** A memo that cites an official register is materially stronger than one citing a company's own website, and a firm defending a past decision will be judged on the quality of the sources it relied on. The authority ordering should therefore be visible in the product — an analyst should be able to see at a glance whether a link in the chain rests on a register or on inference.

**Known risk — alert fatigue.** This is now the primary product risk, ahead of agent accuracy. A monitoring product that cries wolf is worse than no monitoring product, because it produces the appearance of coverage while delivering none, and the failure is silent. Mitigations: materiality classification as a tested, pure module; immaterial changes recorded but not alerted; false-positive suppression that is visible and reversible; alert volume tracked as a health metric with a defined threshold at which the classifier is retuned.

**Known risk — agent accuracy.** A research agent returning a confidently wrong family tree remains a serious risk. Mitigations already in the design: every fact carries a source URL, confidence gates hard verdicts, low-confidence edges cannot auto-block, and analysts can dispute an edge. This should be monitored as an ongoing accuracy metric, not treated as solved.

**Known risk — source decay.** Source URLs rot, and a monitoring product's evidence must outlive the pages it came from. Snapshotting at discovery is in scope for that reason; it is not optional once the firm's defence of a past decision depends on it.
