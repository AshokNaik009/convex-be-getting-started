/**
 * Application state: the store, the composed firm, and the current route.
 *
 * Every write goes through `mutate`, which takes one of the pure mutations from
 * `store.ts` and persists the result. Components never write to the store
 * directly, so the set of things that can change state stays enumerable.
 */

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { firmOf, slices } from './engine';
import type { Firm } from './engine';
import { localStore } from './store';
import type { AdverseState } from './store';
import type { GraphSlice, User } from '../../core/src/index.js';

const store = localStore();

export type Route =
  | { module: 'dashboard' }
  | { module: 'alerts'; id?: string }
  | { module: 'checks'; id?: string }
  | { module: 'matters'; id?: string }
  | { module: 'entities'; id?: string }
  | { module: 'coverage' }
  | { module: 'settings' };

export type ModuleName = Route['module'];

interface AppValue {
  state: AdverseState;
  mutate: (fn: (s: AdverseState) => AdverseState) => void;
  user: User | null;
  firm: Firm;
  before: GraphSlice;
  after: GraphSlice;
  route: Route;
  go: (route: Route) => void;
  resetAll: () => void;
}

const Ctx = createContext<AppValue | null>(null);

export function AppProvider({
  route,
  go,
  children,
}: {
  route: Route;
  go: (r: Route) => void;
  children: ReactNode;
}) {
  const state = useSyncExternalStore(
    useCallback((fn: () => void) => store.subscribe(fn), []),
    useCallback(() => store.load(), []),
    useCallback(() => store.load(), []),
  );

  const mutate = useCallback(
    (fn: (s: AdverseState) => AdverseState) => store.save(fn(store.load())),
    [],
  );

  const user = useMemo(
    () => state.users.find((u) => u.id === state.session?.userId) ?? null,
    [state.users, state.session],
  );

  // Identity matters here: `firm` keys the scan memo in the engine, so it must
  // change only when the underlying rows do, never on every render.
  const firm = useMemo(
    () => firmOf(state),
    [state.matters, state.parties, state.closedMatterIds],
  );

  const { before, after } = useMemo(() => slices(state), [state.disputes]);

  const value = useMemo(
    () => ({
      state,
      mutate,
      user,
      firm,
      before,
      after,
      route,
      go,
      resetAll: () => store.reset(),
    }),
    [state, mutate, user, firm, before, after, route, go],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

/** localStorage is per-origin, so a load before the store has ever been written. */
export const loadInitialState = () => store.load();
