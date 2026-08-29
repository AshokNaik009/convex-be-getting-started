import { useCallback, useState } from 'react';
import { Onboarding, SignIn, SignUp } from './gate';
import { Coverage, Entities, Matters, Settings } from './modules/book';
import { Alerts, Checks, Dashboard } from './modules/work';
import { Shell } from './shell';
import { AppProvider, useApp } from './state';
import type { Route } from './state';

/**
 * Three gates before the application, in order: authenticated, onboarded, then
 * routed. Each is a separate check rather than one combined flag, because a
 * half-finished onboarding must resume where it stopped rather than sending the
 * analyst back to sign-in.
 */
function Gated() {
  const { state } = useApp();
  const [wantsSignUp, setWantsSignUp] = useState(false);

  if (!state.session) {
    const noFirmYet = state.users.length === 0;
    return noFirmYet || wantsSignUp ? (
      <SignUp onSwitch={() => setWantsSignUp(false)} />
    ) : (
      <SignIn onSwitch={() => setWantsSignUp(true)} />
    );
  }

  if (state.onboarding.step !== 'done') return <Onboarding />;

  return (
    <Shell>
      <Module />
    </Shell>
  );
}

function Module() {
  const { route } = useApp();
  switch (route.module) {
    case 'alerts': return <Alerts />;
    case 'checks': return <Checks />;
    case 'matters': return <Matters />;
    case 'entities': return <Entities />;
    case 'coverage': return <Coverage />;
    case 'settings': return <Settings />;
    default: return <Dashboard />;
  }
}

export default function App() {
  const [route, setRoute] = useState<Route>({ module: 'dashboard' });
  const go = useCallback((next: Route) => {
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <AppProvider route={route} go={go}>
      <Gated />
    </AppProvider>
  );
}
