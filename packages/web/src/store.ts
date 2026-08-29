/**
 * The firm's system of record.
 *
 * The seeded book (`book.json`) is immutable base data: real entities, real
 * ownership, real citations. Everything a *person* does — running a check,
 * deciding it, triaging an alert, disputing an edge, opening a matter — is
 * written here instead, because none of it can be derived from the graph.
 *
 * Shaped for Convex on purpose. State is a set of tables of rows with ids, and
 * every mutation below is a pure `(state, args) => state` that does exactly one
 * logical write. Porting is then mechanical: each function becomes a Convex
 * mutation body, `load` becomes a query, and `subscribe` becomes reactivity.
 * Nothing else in the app touches persistence.
 */

import type {
  AlertRecord,
  AlertResolution,
  AlertStatus,
  Check,
  CheckDecision,
  Dispute,
  Firm,
  Matter,
  Party,
  Suppression,
  User,
  UserRole,
} from '../../core/src/index.js';

const KEY = 'adverse.state.v1';

export interface Session {
  userId: string;
  firmId: string;
  startedAt: string;
}

/**
 * Onboarding is a state machine, not a flag: the first full pass is the moment
 * the product proves itself (story 114), and it has to be re-enterable if the
 * analyst closes the tab halfway through.
 */
export type OnboardingStep = 'firm' | 'import' | 'scanning' | 'done';

export interface OnboardingState {
  step: OnboardingStep;
  /** Written when the first pass completes, so the result survives a reload. */
  summary?: {
    completedAt: string;
    entities: number;
    matters: number;
    hard: number;
    possible: number;
    clear: number;
  };
}

export interface AdverseState {
  session: Session | null;
  firm: Firm | null;
  users: User[];
  onboarding: OnboardingState;

  checks: Check[];
  alerts: AlertRecord[];
  disputes: Dispute[];
  suppressions: Suppression[];

  /** Matters and parties created in the app, layered over the seeded book. */
  matters: Matter[];
  parties: Party[];
  closedMatterIds: string[];
}

export const emptyState = (): AdverseState => ({
  session: null,
  firm: null,
  users: [],
  onboarding: { step: 'firm' },
  checks: [],
  alerts: [],
  disputes: [],
  suppressions: [],
  matters: [],
  parties: [],
  closedMatterIds: [],
});

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

export interface Store {
  load(): AdverseState;
  save(next: AdverseState): void;
  subscribe(fn: () => void): () => void;
  reset(): void;
}

/**
 * Today's implementation. Swapping in Convex means replacing this object and
 * nothing else — every caller goes through `load` / `save` / `subscribe`.
 */
export function localStore(): Store {
  const listeners = new Set<() => void>();

  /**
   * The snapshot is cached, not re-parsed per call.
   *
   * `useSyncExternalStore` compares snapshots by reference and re-renders when
   * they differ. Parsing JSON on every read hands it a new object each time, so
   * it re-renders forever — React fails this with "Maximum update depth
   * exceeded" rather than merely being slow. The cache is cleared on every write
   * and is the only thing keeping that identity stable.
   */
  let snapshot: AdverseState | null = null;

  const read = (): AdverseState => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return emptyState();
      // Merge over a fresh empty state so a document written by an older build
      // cannot leave a newer field undefined.
      return { ...emptyState(), ...(JSON.parse(raw) as AdverseState) };
    } catch {
      return emptyState();
    }
  };

  const invalidate = () => {
    snapshot = null;
    for (const fn of listeners) fn();
  };

  return {
    load() {
      if (!snapshot) snapshot = read();
      return snapshot;
    },
    save(next) {
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // A full or disabled store must not take the app down with it.
      }
      snapshot = next;
      for (const fn of listeners) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    reset() {
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
      invalidate();
    },
  };
}

// ---------------------------------------------------------------------------
// Mutations — one logical write each, so each becomes a Convex mutation as-is.
// ---------------------------------------------------------------------------

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

export function signUp(
  state: AdverseState,
  input: { firmName: string; name: string; email: string; role: UserRole },
): AdverseState {
  const firm: Firm = { id: id('firm'), name: input.firmName, createdAt: now() };
  const user: User = {
    id: id('user'),
    name: input.name,
    email: input.email,
    role: input.role,
  };
  return {
    ...state,
    firm,
    users: [user],
    session: { userId: user.id, firmId: firm.id, startedAt: now() },
    onboarding: { step: 'import' },
  };
}

export function signIn(state: AdverseState, email: string): AdverseState {
  const user = state.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user || !state.firm) return state;
  return { ...state, session: { userId: user.id, firmId: state.firm.id, startedAt: now() } };
}

export const signOut = (state: AdverseState): AdverseState => ({ ...state, session: null });

export const setOnboardingStep = (state: AdverseState, step: OnboardingStep): AdverseState => ({
  ...state,
  onboarding: { ...state.onboarding, step },
});

export function completeOnboarding(
  state: AdverseState,
  summary: NonNullable<OnboardingState['summary']>,
): AdverseState {
  return { ...state, onboarding: { step: 'done', summary } };
}

// --- Checks ----------------------------------------------------------------

export const recordCheck = (state: AdverseState, check: Check): AdverseState => ({
  ...state,
  checks: [check, ...state.checks],
});

/**
 * Records what a person decided, leaving the computed verdict untouched.
 *
 * `rationale` is demanded by the caller when the decision departs from the
 * verdict; the store keeps whatever it is given, because a store that silently
 * drops a rationale is worse than one that never asked for it.
 */
export function decideCheck(
  state: AdverseState,
  args: {
    checkId: string;
    decision: CheckDecision;
    decidedBy: string;
    rationale?: string;
    openedMatterId?: string;
  },
): AdverseState {
  return {
    ...state,
    checks: state.checks.map((c) =>
      c.id === args.checkId
        ? {
            ...c,
            decision: args.decision,
            decidedAt: now(),
            decidedBy: args.decidedBy,
            rationale: args.rationale,
            openedMatterId: args.openedMatterId,
          }
        : c,
    ),
  };
}

// --- Alerts ----------------------------------------------------------------

/**
 * Reconcile derived corporate actions into stored alert rows.
 *
 * The diff is recomputed on every read and will happily produce the same action
 * again. Existing rows keep their status, assignee and resolution; only genuinely
 * new actions are inserted. Overwriting here would silently reopen resolved work.
 */
export function reconcileAlerts(state: AdverseState, derived: AlertRecord[]): AdverseState {
  const known = new Map(state.alerts.map((a) => [a.id, a]));
  const merged = derived.map((d) => {
    const existing = known.get(d.id);
    return existing ? { ...d, status: existing.status, assigneeId: existing.assigneeId, resolution: existing.resolution, resolvedAt: existing.resolvedAt, resolvedBy: existing.resolvedBy, note: existing.note } : d;
  });
  return { ...state, alerts: merged };
}

export function updateAlert(
  state: AdverseState,
  args: {
    alertId: string;
    status?: AlertStatus;
    assigneeId?: string | undefined;
    resolution?: AlertResolution;
    resolvedBy?: string;
    note?: string;
  },
): AdverseState {
  return {
    ...state,
    alerts: state.alerts.map((a) =>
      a.id === args.alertId
        ? {
            ...a,
            status: args.status ?? a.status,
            assigneeId: 'assigneeId' in args ? args.assigneeId : a.assigneeId,
            resolution: args.resolution ?? a.resolution,
            resolvedAt: args.status === 'resolved' ? now() : a.resolvedAt,
            resolvedBy: args.resolvedBy ?? a.resolvedBy,
            note: args.note ?? a.note,
          }
        : a,
    ),
  };
}

// --- Disputes and suppressions (D14 — two different acts) ------------------

export const addDispute = (
  state: AdverseState,
  args: { relationshipId: string; reason: string; raisedBy: string },
): AdverseState => ({
  ...state,
  disputes: [
    ...state.disputes.filter((d) => d.relationshipId !== args.relationshipId),
    { ...args, raisedAt: now() },
  ],
});

export const withdrawDispute = (state: AdverseState, relationshipId: string): AdverseState => ({
  ...state,
  disputes: state.disputes.filter((d) => d.relationshipId !== relationshipId),
});

export const addSuppression = (
  state: AdverseState,
  args: { alertId: string; matterId: string; reason?: string; raisedBy: string },
): AdverseState => ({
  ...state,
  suppressions: [
    ...state.suppressions.filter(
      (s) => !(s.alertId === args.alertId && s.matterId === args.matterId),
    ),
    { ...args, raisedAt: now() },
  ],
});

// --- Matters ---------------------------------------------------------------

export function createMatter(
  state: AdverseState,
  args: {
    name: string;
    ref: string;
    leadPartner: string;
    parties: { entityId: string; role: Party['role'] }[];
  },
): { state: AdverseState; matterId: string } {
  const matterId = args.ref;
  const matter: Matter = {
    id: matterId,
    ref: args.ref,
    name: args.name,
    leadPartner: args.leadPartner,
    openedAt: now(),
  };
  return {
    state: {
      ...state,
      matters: [matter, ...state.matters],
      parties: [
        ...state.parties,
        ...args.parties.map((p) => ({ matterId, entityId: p.entityId, role: p.role })),
      ],
    },
    matterId,
  };
}

export const addParty = (state: AdverseState, party: Party): AdverseState => ({
  ...state,
  parties: [...state.parties, party],
});

export const removeParty = (
  state: AdverseState,
  args: { matterId: string; entityId: string; role: Party['role'] },
): AdverseState => ({
  ...state,
  parties: state.parties.filter(
    (p) =>
      !(p.matterId === args.matterId && p.entityId === args.entityId && p.role === args.role),
  ),
});

export const closeMatter = (state: AdverseState, matterId: string): AdverseState => ({
  ...state,
  closedMatterIds: [...new Set([...state.closedMatterIds, matterId])],
});

export const reopenMatter = (state: AdverseState, matterId: string): AdverseState => ({
  ...state,
  closedMatterIds: state.closedMatterIds.filter((id) => id !== matterId),
});

export const newId = id;
