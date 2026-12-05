import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, KeyRound, Copy, Smartphone, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface MfaStatus {
  enabled: boolean;
  enabled_at: string | null;
  recovery_codes_remaining: number;
  session_verified: boolean;
}

async function api<T>(path: string, token: string | null, body?: unknown): Promise<{ ok: boolean; data?: T; error?: string }> {
  try {
    const res = await fetch(`/api/auth/mfa${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) return { ok: false, error: json?.error || 'Request failed.' };
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, error: 'Could not reach the server.' };
  }
}

const inputCls =
  'w-full px-4 py-3 bg-slate-900/90 border border-slate-800 rounded-xl text-center text-lg tracking-[0.35em] font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:border-plug-accent';
const primaryBtn =
  'px-5 py-3 bg-plug-accent hover:bg-plug-accentHover text-plug-dark font-extrabold text-sm rounded-xl transition-all disabled:opacity-50';
const ghostBtn =
  'px-4 py-2.5 rounded-xl border border-slate-700 text-slate-200 text-xs font-semibold hover:bg-slate-800/60 disabled:opacity-50';

const digitsOnly = (v: string) => v.replace(/\D/g, '').slice(0, 6);

export const MfaSettingsPage: React.FC<{ onNavigate?: (tab: string) => void }> = ({ onNavigate }) => {
  const { user, token, adoptToken } = useAuth();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [setup, setSetup] = useState<{ secret: string; otpauth_url: string } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'idle' | 'disable' | 'regen'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const r = await api<MfaStatus>('/status', token);
    if (r.ok && r.data) setStatus(r.data);
    else setError(r.error || 'Could not load two-step verification status.');
  };

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, token]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center text-slate-300 text-sm">
        Sign in to manage two-step verification.{' '}
        {onNavigate && (
          <button className="text-plug-accent font-bold hover:underline" onClick={() => onNavigate('login')}>Sign in</button>
        )}
      </div>
    );
  }

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  const startSetup = () => run(async () => {
    const r = await api<{ secret: string; otpauth_url: string }>('/setup', token, {});
    if (!r.ok || !r.data) return setError(r.error || 'Could not start setup.');
    setSetup(r.data);
    setCode('');
  });

  const confirmEnable = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ recovery_codes: string[]; token: string }>('/enable', token, { code });
      if (!r.ok || !r.data) { setCode(''); return setError(r.error || 'That code did not work.'); }
      setSetup(null);
      setCode('');
      setRecoveryCodes(r.data.recovery_codes);
      adoptToken(r.data.token);
      await load();
    });
  };

  const confirmWithCode = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (mode === 'disable') {
        const r = await api<{ token: string }>('/disable', token, { code });
        if (!r.ok || !r.data) { setCode(''); return setError(r.error || 'That code did not work.'); }
        adoptToken(r.data.token);
        setRecoveryCodes(null);
      } else if (mode === 'regen') {
        const r = await api<{ recovery_codes: string[] }>('/recovery-codes', token, { code });
        if (!r.ok || !r.data) { setCode(''); return setError(r.error || 'That code did not work.'); }
        setRecoveryCodes(r.data.recovery_codes);
      }
      setMode('idle');
      setCode('');
      await load();
    });
  };

  const copy = (text: string) => {
    try { navigator.clipboard?.writeText(text); } catch { /* ignore */ }
  };

  const groupedSecret = setup?.secret.match(/.{1,4}/g)?.join(' ') ?? '';

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-6">
      <div className="bg-plug-card border border-plug-border rounded-3xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center border ${status?.enabled ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-amber-500/10 border-amber-500/30 text-amber-400'}`}>
            {status?.enabled ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-black text-white">Two-step verification</h2>
            <p className="text-xs text-slate-400 mt-1">
              Uses an authenticator app (Google Authenticator, Authy, 1Password, Microsoft Authenticator).
              Required before you can connect a bank account.
            </p>
            {status && (
              <p className="text-xs mt-2 font-semibold">
                {status.enabled ? (
                  <span className="text-emerald-400">On · {status.recovery_codes_remaining} recovery codes left</span>
                ) : (
                  <span className="text-amber-400">Off</span>
                )}
              </p>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2" role="alert">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Not enabled, not in setup */}
        {status && !status.enabled && !setup && (
          <div className="mt-6">
            <button className={primaryBtn} onClick={startSetup} disabled={busy}>Turn on two-step verification</button>
          </div>
        )}

        {/* Setup in progress */}
        {setup && (
          <div className="mt-6 space-y-5">
            <ol className="space-y-4 text-sm text-slate-300">
              <li>
                <span className="font-bold text-white">1. Add MoneyPlugHub to your authenticator app.</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  <a href={setup.otpauth_url} className={ghostBtn + ' inline-flex items-center gap-1.5'}>
                    <Smartphone className="w-3.5 h-3.5" /> Open in authenticator (on this phone)
                  </a>
                </div>
                <p className="text-xs text-slate-400 mt-3">Or choose “enter a setup key” in the app and type:</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 min-w-0 break-all px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 font-mono text-sm text-plug-accent">{groupedSecret}</code>
                  <button className={ghostBtn} onClick={() => copy(setup.secret)} aria-label="Copy setup key"><Copy className="w-3.5 h-3.5" /></button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Account: {user.email} · Type: time-based</p>
              </li>
              <li>
                <span className="font-bold text-white">2. Enter the 6-digit code the app shows.</span>
                <form onSubmit={confirmEnable} className="mt-2 flex gap-2">
                  <input
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(digitsOnly(e.target.value))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    aria-label="Authentication code"
                    className={inputCls}
                  />
                  <button className={primaryBtn} disabled={busy || code.length !== 6}>Turn on</button>
                </form>
              </li>
            </ol>
            <button className="text-xs text-slate-400 hover:text-slate-200" onClick={() => { setSetup(null); setCode(''); }}>Cancel</button>
          </div>
        )}

        {/* Enabled: manage */}
        {status?.enabled && !recoveryCodes && mode === 'idle' && (
          <div className="mt-6 flex flex-wrap gap-2">
            <button className={ghostBtn} onClick={() => { setMode('regen'); setCode(''); setError(null); }}>Get new recovery codes</button>
            <button className={ghostBtn + ' !border-rose-500/40 !text-rose-300'} onClick={() => { setMode('disable'); setCode(''); setError(null); }}>Turn off</button>
          </div>
        )}

        {mode !== 'idle' && (
          <form onSubmit={confirmWithCode} className="mt-6 space-y-3">
            <p className="text-sm text-slate-300">
              {mode === 'disable'
                ? 'Enter a current code to turn off two-step verification. You won’t be able to connect banks while it’s off.'
                : 'Enter a current code. Your old recovery codes will stop working.'}
            </p>
            <div className="flex gap-2">
              <input
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.slice(0, 12))}
                autoComplete="one-time-code"
                placeholder="123456"
                aria-label="Authentication code"
                className={inputCls}
              />
              <button className={primaryBtn} disabled={busy || code.length < 6}>Confirm</button>
            </div>
            <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={() => { setMode('idle'); setCode(''); }}>Cancel</button>
          </form>
        )}
      </div>

      {/* Recovery codes, shown once */}
      {recoveryCodes && (
        <div className="bg-plug-card border border-amber-500/40 rounded-3xl p-6 sm:p-8">
          <div className="flex items-center gap-2 text-amber-300 font-bold">
            <KeyRound className="w-5 h-5" /> Save your recovery codes
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Each code works once if you lose your phone. This is the only time they’re shown. Store them in a password manager.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 font-mono text-sm">
            {recoveryCodes.map((c) => (
              <div key={c} className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-100 text-center">{c}</div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={ghostBtn + ' inline-flex items-center gap-1.5'} onClick={() => copy(recoveryCodes.join('\n'))}>
              <Copy className="w-3.5 h-3.5" /> Copy all
            </button>
            <button className={primaryBtn} onClick={() => setRecoveryCodes(null)}>I’ve saved them</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MfaSettingsPage;
