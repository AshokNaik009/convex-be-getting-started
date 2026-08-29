/**
 * Everything before the application: sign in, sign up, and the first full pass.
 *
 * Authentication is MOCKED. There is no password, no token and no verification —
 * it exists so the product has an identity to attribute work to, because a
 * conflicts system that cannot say who ran a check and who decided it is not a
 * system of record. Wiring a real provider replaces this file and nothing else.
 */

import { useEffect, useState } from 'react';
import { book, entityName, scanBook, tally } from './engine';
import { useApp } from './state';
import {
  completeOnboarding,
  setOnboardingStep,
  signIn as signInMutation,
  signUp as signUpMutation,
} from './store';
import type { UserRole } from '../../core/src/index.js';

const nf = new Intl.NumberFormat('en-US');

function GateSide({ caption }: { caption: string }) {
  return (
    <aside className="gate-side">
      <div>
        <div className="brand" style={{ color: '#fff', fontSize: 22 }}>
          Adverse<span style={{ color: 'var(--coral)' }}>.</span>
        </div>
      </div>
      <div>
        <div className="t-card" style={{ color: '#fff', maxWidth: '16ch', lineHeight: 1.15 }}>
          The firm's relationship graph, kept true.
        </div>
        <p className="t-caption" style={{ opacity: 0.75, marginTop: 20, maxWidth: '46ch' }}>
          {caption}
        </p>
      </div>
      <div className="t-label" style={{ color: 'rgba(255,255,255,0.45)' }}>
        Demo · sign-in is mocked
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------

export function SignIn({ onSwitch }: { onSwitch: () => void }) {
  const { state, mutate } = useApp();
  const known = state.users[0];
  const [email, setEmail] = useState(known?.email ?? '');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      setError('No account with that address on this device. Create the firm instead.');
      return;
    }
    mutate((s) => signInMutation(s, email.trim()));
  };

  return (
    <div className="gate">
      <GateSide caption="Every conflicts check a firm runs is correct on the day it runs. Adverse re-runs them as ownership moves." />
      <main className="gate-main">
        <form className="gate-form" onSubmit={submit}>
          <h1 className="t-section" style={{ fontSize: 36, marginBottom: 8 }}>Sign in</h1>
          <p className="muted" style={{ marginTop: 0, marginBottom: 28 }}>
            {known ? `Welcome back to ${state.firm?.name}.` : 'No firm exists on this device yet.'}
          </p>

          <div className="field">
            <label htmlFor="email">Work email</label>
            <input
              id="email"
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(''); }}
              placeholder="you@firm.com"
            />
          </div>

          {error && (
            <p className="t-caption" style={{ color: 'var(--error)', marginTop: -4 }}>{error}</p>
          )}

          <button className="btn" type="submit" style={{ width: '100%', marginTop: 8 }}>
            Continue
          </button>
          <p className="t-caption muted" style={{ marginTop: 20 }}>
            No password — this is a demo build.{' '}
            <button type="button" className="btn-text" style={{ fontSize: 14 }} onClick={onSwitch}>
              Set up a firm instead
            </button>
          </p>
        </form>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function SignUp({ onSwitch }: { onSwitch: () => void }) {
  const { mutate } = useApp();
  const [firmName, setFirmName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('analyst');

  return (
    <div className="gate">
      <GateSide caption="A firm with 400 open matters is carrying an unknown number of live conflicts right now, and has no mechanism capable of finding them." />
      <main className="gate-main">
        <form
          className="gate-form"
          onSubmit={(e) => {
            e.preventDefault();
            mutate((s) => signUpMutation(s, { firmName: firmName.trim(), name: name.trim(), email: email.trim(), role }));
          }}
        >
          <h1 className="t-section" style={{ fontSize: 36, marginBottom: 8 }}>Set up your firm</h1>
          <p className="muted" style={{ marginTop: 0, marginBottom: 28 }}>
            Takes a minute. You will load your book on the next screen.
          </p>

          <div className="field">
            <label htmlFor="firm">Firm name</label>
            <input id="firm" className="input" required value={firmName}
              onChange={(e) => setFirmName(e.target.value)} placeholder="Haddad &amp; Okonjo LLP" />
          </div>
          <div className="field">
            <label htmlFor="name">Your name</label>
            <input id="name" className="input" required value={name}
              onChange={(e) => setName(e.target.value)} placeholder="A. Haddad" />
          </div>
          <div className="field">
            <label htmlFor="signup-email">Work email</label>
            <input id="signup-email" className="input" type="email" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@firm.com" />
          </div>
          <div className="field">
            <label htmlFor="role">Your role</label>
            <select id="role" className="input" value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}>
              <option value="analyst">Conflicts analyst</option>
              <option value="partner">Partner</option>
              <option value="admin">Firm administrator</option>
            </select>
          </div>

          <button className="btn" type="submit" style={{ width: '100%', marginTop: 8 }}>
            Create firm
          </button>
          <p className="t-caption muted" style={{ marginTop: 20 }}>
            Already set up?{' '}
            <button type="button" className="btn-text" style={{ fontSize: 14 }} onClick={onSwitch}>
              Sign in
            </button>
          </p>
        </form>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Onboarding — the first full pass IS the product's proof (story 114).
//
// It is shown running rather than reported as a finished number, because the
// claim being made is that these conflicts were already in the firm's book
// before Adverse arrived. A number that simply appears asks to be trusted; a
// number the analyst watches being derived from their own book does not.
// ---------------------------------------------------------------------------

export function Onboarding() {
  const { state, mutate } = useApp();
  const step = state.onboarding.step;

  if (step === 'import') return <ImportStep />;
  if (step === 'scanning') return <ScanStep />;
  return (
    <div className="gate-main">
      <button className="btn" onClick={() => mutate((s) => setOnboardingStep(s, 'import'))}>
        Continue setup
      </button>
    </div>
  );
}

function Steps({ at }: { at: 'import' | 'scanning' | 'done' }) {
  const order = ['import', 'scanning', 'done'] as const;
  const labels = { import: 'Load the book', scanning: 'First pass', done: 'Findings' };
  return (
    <div className="steps">
      {order.map((s, i) => (
        <span key={s}>
          {i > 0 && <span className="step-sep" style={{ margin: '0 8px' }}>/</span>}
          <span className="step" data-on={order.indexOf(at) >= i}>{labels[s]}</span>
        </span>
      ))}
    </div>
  );
}

function ImportStep() {
  const { mutate } = useApp();
  return (
    <div className="gate">
      <GateSide caption="Adverse never asks a firm to re-key its book. It reads what the firm already has, resolves each name against the register, and keeps the link." />
      <main className="gate-main">
        <div className="gate-form" style={{ maxWidth: 460 }}>
          <Steps at="import" />
          <h1 className="t-section" style={{ fontSize: 34, marginBottom: 8 }}>Load your book</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            Matters, clients and counterparties. Adverse resolves each name against the
            GLEIF register and keeps the binding as evidence, not as a field.
          </p>

          <div
            className="card-stone"
            style={{ marginTop: 24, textAlign: 'center', padding: 32, borderRadius: 'var(--r-sm)' }}
          >
            <div className="t-label">demo book</div>
            <div className="t-feature" style={{ marginTop: 10 }}>
              {nf.format(book.matters.length)} matters · {nf.format(book.entities.length)} entities
            </div>
            <p className="t-caption muted" style={{ marginTop: 10, marginBottom: 0 }}>
              Entities, ownership chains and citations are real GLEIF records from the
              golden copy published {book.meta.source.publishDate}. The firm, its matters and
              every role assignment are invented.
            </p>
          </div>

          <button
            className="btn"
            style={{ width: '100%', marginTop: 20 }}
            onClick={() => mutate((s) => setOnboardingStep(s, 'scanning'))}
          >
            Import this book
          </button>
          <p className="t-caption muted" style={{ marginTop: 14 }}>
            CSV and practice-management imports are not built. This loads the seeded
            demo book instead of pretending to parse a file.
          </p>
        </div>
      </main>
    </div>
  );
}

function ScanStep() {
  const { mutate, firm, after } = useApp();
  const [progress, setProgress] = useState(0);
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    // No "have I already run?" ref guard here.
    //
    // StrictMode mounts, unmounts and remounts effects in development. A ref
    // guard lets the FIRST mount start the interval, the cleanup clears it, and
    // the second mount then returns early — so nothing ever ticks and onboarding
    // hangs at 0%. The cleanup below is the only guard needed: each mount owns
    // exactly one interval and disposes of it.
    let cancelled = false;

    // The scan itself is synchronous and takes about a second. It is stepped
    // through here so the analyst sees their own matters being checked rather
    // than a spinner — the point is that this ran against their book.
    const results = scanBook(after, firm);
    const t = tally(results);
    const notable = results.filter((r) => r.verdict.status !== 'clear').slice(0, 60);

    const STEPS = 40;
    let i = 0;
    const tick = setInterval(() => {
      if (cancelled) return;
      i++;
      setProgress(Math.min(100, Math.round((i / STEPS) * 100)));
      const found = notable[i - 1];
      if (found) {
        setLines((prev) => [
          `${found.verdict.status.toUpperCase().padEnd(9)} ${entityName(found.clientId)}`,
          ...prev,
        ].slice(0, 9));
      }
      if (i >= STEPS) {
        clearInterval(tick);
        mutate((s) =>
          completeOnboarding(s, {
            completedAt: new Date().toISOString(),
            entities: book.entities.length,
            matters: firm.matters.length,
            hard: t.hard,
            possible: t.possible,
            clear: t.clear,
          }),
        );
      }
    }, 45);

    return () => {
      cancelled = true;
      clearInterval(tick);
    };
  }, [after, firm, mutate]);

  return (
    <div className="gate">
      <GateSide caption="The first pass is run against the book as it stands today. Nothing is planted: roles were assigned without checking for collisions, so whatever it finds was already there." />
      <main className="gate-main">
        <div className="gate-form" style={{ maxWidth: 520 }}>
          <Steps at="scanning" />
          <h1 className="t-section" style={{ fontSize: 34, marginBottom: 8 }}>
            Checking every matter
          </h1>
          <p className="muted" style={{ marginTop: 0 }}>
            Each client is checked against every adverse party on every other matter,
            following ownership in both directions.
          </p>

          <div className="progress" style={{ marginTop: 24 }}>
            <i style={{ width: `${progress}%` }} />
          </div>

          <div style={{ marginTop: 20, minHeight: 200 }}>
            {lines.map((l, i) => (
              <div className="scanline" key={i} style={{ opacity: 1 - i * 0.1 }}>{l}</div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
