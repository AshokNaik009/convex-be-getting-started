Adverse — Product Requirements Document
A conflicts-aware matter CRM for law firms.

Built for: Collabute × TheBlock. AI Hackathon, Dubai — 30 August 2026, 10:00–18:00 Required partners: Devin (Cognition), Convex, Context.dev


1. The problem
Before a law firm can accept a client, it must confirm that acting for them does not conflict with anyone the firm already represents. This is not optional — it is a professional conduct obligation, and a missed conflict can cost a firm a matter, a client relationship, or its licence.

The lookup itself is trivial. The problem is that conflicts hide in corporate structure. The prospective client presents as a clean name. Its ultimate parent is the adversary in a matter the firm opened eight months ago, under a different name, for a different partner, in a different office.

Today this is resolved by a paralegal with a browser and two days. It blocks the engagement letter, it delays revenue, and it still gets missed.

Adverse makes the corporate family tree part of the CRM record, continuously, automatically.


2. Users and buyer




Primary user
Business intake / conflicts analyst at a mid-size firm
Secondary user
Partner opening a matter; general counsel running vendor intake
Buyer
Firm COO or Head of Risk & Compliance
Budget line
Risk and compliance, not IT — a budget that exists and is defended
Beachhead
DIFC / ADGM firms: dense corporate structures, multi-jurisdiction groups, active regulators



3. Why this is buildable now
Establishing a corporate family tree is a multi-step research task: follow ownership disclosures, read filings, chase subsidiaries, cite sources. Until recently that required a human. It is now an agent task — but specifically an agent with a browser, a filesystem, and the ability to run code, not a chat model with a search tool.

That is the argument for this stack, and it is not a retrofit:

Context.dev answers "what does this page say, as structured data" — fast, cheap, no VM.
Devin answers "go find out" — multi-step, stateful, sandboxed, returns structured output.
Convex is the firm's memory — the graph of who acts for whom, reactive across every seat in the firm.


4. Scope
In scope (hackathon day)
Intake a prospective client by domain
Instant enrichment of the record from the live web
First-pass conflict check against the firm's existing book of business
Escalation of ambiguous hits to a deep Devin investigation
Conflict verdict with cited sources, visible in real time to every seat
Local-tier document triage for privileged material (desktop only)
Explicitly out of scope
Billing. Time tracking. Document management. Email sync. Calendar. Auth beyond a hardcoded firm. Mobile. Anything with the word "workflow builder" in it.

These are slides, not code.


5. Core flows
Flow A — Intake and enrichment (target: under 5 seconds)
Analyst pastes acme-holdings.ae into intake.

Convex action fans out three Context.dev calls in parallel:

Brand retrieve → logo, description, address, socials
Classification → NAICS / SIC industry codes
Extract (JSON schema) → legal entity name, parent company, jurisdiction, listed directors

Record materialises in the UI with a logo and industry code. This is the visual hook and it is nearly instant.
Flow B — First-pass conflict check (target: under 2 seconds)
Convex vector search runs the enriched entity against the parties table — existing clients, counterparties, and related entities across all open matters.

Three outcomes:

Clear — no match above threshold. Record opens.
Hard conflict — direct name match on an adverse party. Blocked immediately, no Devin needed.
Possible conflict — partial match, name similarity, or a shared parent hint from Flow A. Low confidence, insufficient to act on.

The third outcome is the product.
Flow C — Deep investigation (target: under 4 minutes, ≤3 ACUs)
Analyst clicks Investigate. Convex workflow dispatches a headless Devin session.

Devin receives a bounded brief: establish the corporate family tree for this entity. Follow ownership disclosures, filings, and the entity's own site. Return parent, ultimate parent, subsidiaries, and directors — each with a source URL.

Devin has Context.dev wired in as an MCP tool, so its page reads are cheap and structured rather than raw browsing.

Session returns structured output → posts to a Convex HTTP action → written to the entity graph → re-runs the conflict check against the newly discovered relatives.

Verdict flips: hard conflict — prospective client is a subsidiary of Meridian Group, adverse party in Matter M-2291, with the source URL that establishes the link.
Flow D — Privileged document triage (desktop tier)
Electron watches a local matter folder. New documents are triaged on-device by a local model — party names extracted, matched against the graph. Document contents never leave the machine.

The line, stated once on stage: privileged data stays local, public research goes to the sandbox.


6. Architecture
┌─────────────────────────────────────────────────────┐

│  Electron shell (Vite + React)                      │

│  · local folder watcher                             │

│  · local model endpoint (privileged tier)           │

└───────────────────────┬─────────────────────────────┘

                        │ reactive subscriptions

┌───────────────────────▼─────────────────────────────┐

│  CONVEX — firm memory + orchestration               │

│  · entities, matters, parties, conflicts            │

│  · vector search (first-pass check)                 │

│  · Workflow component (durable investigations)      │

│  · HTTP actions (Devin result callback)             │

│  · crons (monitor re-runs)                          │

└──────────┬───────────────────────┬──────────────────┘

           │                       │

┌──────────▼──────────┐  ┌─────────▼───────────────────┐

│  CONTEXT.DEV        │  │  DEVIN (headless)           │

│  perception         │  │  investigation              │

│  · brand retrieve   │  │  · corporate family tree    │

│  · classification   │  │  · multi-step + sourced     │

│  · extract (schema) │  │  · structured output        │

│  · sitemap crawl    │  │  · Context.dev via MCP ─────┼──┐

│  · monitors         │  └─────────────────────────────┘  │

└─────────────────────┘◄─────────────────────────────────┘

Brain tiers are assigned by what the work requires, not by user preference. The local tier cannot do sandboxed execution. The sandbox tier must not see privileged data. They are different jobs, not alternatives.


7. Data model (Convex)
entities:     { domain, legalName, displayName, logoUrl, naics, sic,

                jurisdiction, address, parentId?, ultimateParentId?,

                enrichedAt, embedding }

relationships:{ fromEntityId, toEntityId, kind: "parent"|"subsidiary"|"director",

                sourceUrl, discoveredBy: "context"|"devin", confidence }

matters:      { ref, name, openedAt, leadPartner, status }

parties:      { matterId, entityId, role: "client"|"adverse"|"related" }

conflictChecks:{ entityId, status: "clear"|"possible"|"hard",

                 matchedPartyIds[], reasoning, checkedAt }

investigations:{ entityId, devinSessionId, state, acuSpent,

                 startedAt, completedAt, result }

Indexes: vector index on entities.embedding; by-domain on entities; by-matter on parties.


8. Partner integration spec
Context.dev — 15,000 credits
Endpoint
Use
Cost
Brand retrieve
Record enrichment
10
Classification (NAICS/SIC)
Industry codes, conflict rules
10
Extract (JSON schema)
Corporate structure from site
10
Scrape → markdown
Disclosure pages
1/page
Sitemap crawl
Index counterparty site
1/page
Monitors
Watch client newsrooms for events
—


Budget: ~30 credits per fully enriched entity. Seeding a 100-company book of business ≈ 3,000 credits. Leaves ~12,000 for the day. Not a constraint — index generously.
Convex
Vector search, Workflow component, HTTP actions, crons, reactive queries. The multi-seat real-time conflict alert is the collaboration story and comes free with the platform.
Devin — $200 ≈ 88 ACUs
Allocation
ACUs
Exploration and prompt iteration (Ask Devin — free)
0
Dispatch loop development
15
Pre-baked demo investigations (cached in Convex)
25
Live demo + one retry
20
Reserve
28


Set a 3-ACU per-session budget cap before the first API call. One runaway session can burn a quarter of the budget unattended.

Do not build the app with Devin. Use Cursor or Claude Code on an existing subscription. Every ACU spent on scaffolding is stolen from the runtime demonstration that constitutes the actual integration.


9. Devin dispatch contract
Brief shape (pinned as a Playbook so every session behaves identically):

Establish the corporate ownership structure for {legalName} ({domain}, {jurisdiction}). Identify: immediate parent, ultimate parent, known subsidiaries, named directors. Every fact requires a source URL. Public sources only. Do not attempt to log in to any system. Return structured output matching the schema. Stop after 3 ACUs.

Structured output:

{

  "entity": { "legalName": "string", "jurisdiction": "string" },

  "immediateParent": { "name": "string", "sourceUrl": "string" } | null,

  "ultimateParent": { "name": "string", "sourceUrl": "string" } | null,

  "subsidiaries": [{ "name": "string", "sourceUrl": "string" }],

  "directors": [{ "name": "string", "sourceUrl": "string" }],

  "confidence": "high" | "medium" | "low",

  "notes": "string"

}

Hard rule: Devin never authenticates into a real portal during the demo. Public sources only.


10. Build plan
Time
Milestone
10:00–10:30
Context.dev key via agent quickstart. Convex project up. Confirm Devin API key + set ACU cap.
10:30–11:30
Convex schema. Seed script. Kick off book-of-business enrichment crawl — let it run in background.
11:30–13:00
Intake flow + enrichment UI. First-pass vector conflict check.
13:00–14:30
Devin dispatch layer. Playbook. HTTP action callback. Test with tiny tasks.
14:30–15:30
Investigation UI — live worker card, streaming state, verdict panel.
15:30–16:30
Generate and cache pre-baked demo investigations. Rehearse.
16:30–17:15
Electron shell (loadURL to Vite dev server) + folder watcher. Bail here if behind.
17:15–18:00
Rehearse twice more. Reserve ACUs untouched.


Kill switch: if Electron is not working by 17:15, demo in the browser and describe the local tier verbally. The desktop app is the confidentiality story, not the product.


11. Demo script (90 seconds)
Setup (10s) — "A firm can't take a client who conflicts with an existing one. The conflict is almost never in the name. It's three levels up the ownership chain."
Intake (10s) — Paste domain. Record populates with logo, industry code, address. Live.
First pass (5s) — "Possible conflict. Low confidence. This is where a paralegal loses two days."
Dispatch (5s) — Click Investigate. Worker card appears. Point at the second screen: teammate's view updates simultaneously.
Cut to completed (20s) — Show the cached investigation. Family tree. Hard conflict: subsidiary of Meridian Group, adverse in M-2291. Source URL for the link.
Local tier (15s) — Drop a document into the watched folder. Triaged on-device. "Privileged data stays local, public research goes to the sandbox."
Close (15s) — "Every firm does this manually. It's mandatory, it's billable time nobody bills, and it's the thing that gets missed. Two days to ninety seconds."

Live session runs in the background throughout so the motion is real; cut to the cached result so the timing is not.


12. Risks
Risk
Mitigation
Devin session overruns budget
3-ACU cap set before first call. Reserve held back.
Live session doesn't finish on stage
Pre-baked result cached in Convex. Show motion live, result from cache.
Devin flails without a repo
Give it a scratch workspace repo. Pin behaviour with a Playbook.
Electron eats the afternoon
Web-first build. 17:15 kill switch. Never package — dev mode only.
Local model not downloaded
Pull weights the night before. Hackathon wifi will not save you.
Pre-work disallowed by rules
Confirm with organisers at 10:00. If barred, run the crawl in the first 90 minutes.
Judge reads local tier as "Devin optional"
Frame tiers by requirement, never by preference. Rehearse that sentence.



13. Judging alignment
Criterion
How this scores
Meaningful use of all three
Five Context.dev endpoints; Convex vector + workflow + reactivity; Devin as runtime investigator, not build tool
Real problem
Mandatory professional obligation with a named budget line
Technically credible
Devin does work the other two structurally cannot; the tier split has a compliance rationale
Demonstrable
Ninety seconds, live enrichment, real corporate data
Startup viability
Identified buyer, DIFC/ADGM beachhead, expansion path from wedge to full CRM


The event's perks — founder cohort status, fast-track community approval — indicate judges will weight is this a company over is this a clever hack. Lead the pitch with the buyer, not the architecture.


14. Beyond the day
The conflicts check is the wedge, not the product. Once the entity graph exists and is continuously enriched, the same infrastructure supports:

Matter intake and routing — industry codes route matters to the right practice group
Client event monitoring — Context.dev Monitors on client newsrooms surface M&A, litigation, and regulatory events that create work
Regulatory obligation tracking — DIFC/DFSA/ADGM rulebook monitoring mapped to affected clients
Full matter CRM — billing, documents, and time built on a graph that is already accurate

The insight worth defending: a legal CRM is only useful if its relationship graph is true, and keeping it true is a continuous live-web research problem — not a data entry problem.

