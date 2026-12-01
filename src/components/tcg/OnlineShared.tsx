/**
 * Khela Hobe TCG — shared Online UI: mode banner, auth panel, error box.
 * Online play uses server inventories only; bot play keeps the local
 * localStorage save. Every online screen shows which mode it is in.
 */
'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { onlineErrorMessage, type AuthResult } from '../../game/tcg/onlineApi';
import { useOnlineSession } from '../../game/tcg/onlineSession';

export function ModeBanner({ mode }: { mode: 'online' | 'bot' }) {
  const user = useOnlineSession((s) => s.user);
  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-2xl border p-3 text-sm ${
        mode === 'online' ? 'border-accent/50 bg-accent/10' : 'border-line bg-surface'
      }`}
      role="status"
    >
      <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide ${mode === 'online' ? 'bg-accent text-white' : 'bg-bg text-muted'}`}>
        {mode === 'online' ? 'Online play' : 'Bot play'}
      </span>
      <span className="text-muted">
        {mode === 'online'
          ? user
            ? `Logged in as ${user.username} — cards, coins and rating live on the server.`
            : 'Server inventories only — your bot-play collection on this device is untouched.'
          : 'Local ladder vs bots — cards and coins live on this device only.'}
      </span>
      {mode === 'bot' && (
        <Link href="/tcg/online" className="ml-auto text-sm font-bold text-accent underline">
          Switch to Online →
        </Link>
      )}
      {mode === 'online' && (
        <Link href="/tcg/battle" className="ml-auto text-sm font-bold text-accent underline">
          Switch to Bot play →
        </Link>
      )}
    </div>
  );
}

export function ApiErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="rounded-xl border border-danger/50 bg-danger/10 p-3 text-sm font-semibold text-danger" role="alert">
      {onlineErrorMessage(error)}
    </p>
  );
}

const USERNAME_HINT = '3–20 characters: letters, numbers, underscores.';

export function AuthPanel({ onRegistered }: { onRegistered?: (result: AuthResult) => void }) {
  const login = useOnlineSession((s) => s.login);
  const register = useOnlineSession((s) => s.register);
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [welcome, setWelcome] = useState<AuthResult | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        await login(username.trim(), password);
      } else {
        const result = await register(username.trim(), password);
        setWelcome(result);
        onRegistered?.(result);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (welcome) {
    return (
      <div className="rounded-2xl border border-amber/40 bg-amber/10 p-5" role="status">
        <h2 className="font-display text-lg font-bold">Welcome, {welcome.user.username}! 🎉</h2>
        <p className="mt-1 text-sm text-muted">
          Your starter reward is ready: a free starter pack (
          {welcome.starter ? `${welcome.starter.cards.length} cards` : '5 cards'}) and a 20-card starter deck.
          {welcome.starter && welcome.starter.cards.length > 0 && (
            <>
              {' '}Your first cards: {welcome.starter.cards.map((c) => c.name).join(', ')}.
            </>
          )}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/tcg/online/lobby" className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
            Play online →
          </Link>
          <Link href="/tcg/online/collection" className="rounded-xl border border-line bg-bg px-4 py-2.5 text-sm font-bold">
            See my online collection
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-display text-lg font-bold">Online account</h2>
      <p className="mt-1 text-sm text-muted">
        Register or log in to play ranked 1v1 online. Your online cards, coins and rating live on the server —
        separate from your bot-play collection on this device.
      </p>
      <div className="mt-3 flex gap-2" role="tablist" aria-label="Account">
        {(['login', 'register'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setError(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === t ? 'bg-accent text-white' : 'border border-line bg-bg'}`}
          >
            {t === 'login' ? 'Log in' : 'Register'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-xs font-bold uppercase tracking-wide text-muted">
          Username
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]+"
            title={USERNAME_HINT}
            placeholder="e.g. tasneem_fan"
            autoComplete="username"
            className="mt-1 h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm font-normal normal-case tracking-normal text-ink"
          />
        </label>
        <label className="block text-xs font-bold uppercase tracking-wide text-muted">
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            placeholder="At least 8 characters"
            autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
            className="mt-1 h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm font-normal normal-case tracking-normal text-ink"
          />
        </label>
        <p className="text-xs text-muted">
          {tab === 'register'
            ? 'New accounts get a free starter pack (5 cards) + a 20-card starter deck. One active session per account — logging in again signs out other devices.'
            : USERNAME_HINT}
        </p>
        <ApiErrorBox error={error} />
        <button
          type="submit"
          disabled={busy || username.trim().length < 3 || password.length < 8}
          className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-white disabled:opacity-40 sm:w-auto sm:px-8"
        >
          {busy ? 'Please wait…' : tab === 'login' ? 'Log in' : 'Create account & claim starter pack'}
        </button>
      </form>
    </div>
  );
}

/** Hydrate the online session once (token → /me). Safe to call on any page. */
export function useOnlineHydrate() {
  const hydrate = useOnlineSession((s) => s.hydrate);
  const hydrated = useOnlineSession((s) => s.hydrated);
  return { hydrate, hydrated };
}
