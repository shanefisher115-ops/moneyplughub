import React, { useState } from 'react';
import { ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Wrap anything that needs a verified second factor, e.g. the "Connect bank" (Plaid Link) button:
 *
 *   <MfaGate onNavigate={onNavigate}>
 *     <LinkBankButton />
 *   </MfaGate>
 *
 * - MFA off for the account   -> asks the member to turn it on (links to the 'mfa' tab).
 * - MFA on, not verified now  -> asks for a 6-digit code (step-up), then shows the children.
 * - Verified this session     -> shows the children.
 * The server enforces the same rule; this only provides the UI.
 */
export const MfaGate: React.FC<{ children: React.ReactNode; onNavigate?: (tab: string) => void }> = ({ children, onNavigate }) => {
  const { token, mfaEnabled, mfaVerified, adoptToken } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (mfaVerified) return <>{children}</>;

  if (!mfaEnabled) {
    return (
      <div className="p-5 rounded-2xl border border-amber-500/40 bg-amber-500/5 text-sm text-slate-200">
        <div className="flex items-center gap-2 font-bold text-amber-300"><ShieldCheck className="w-4 h-4" /> Turn on two-step verification first</div>
        <p className="text-xs text-slate-400 mt-1">To protect your bank data, connecting a bank requires an authenticator app.</p>
        {onNavigate && (
          <button className="mt-3 px-4 py-2.5 rounded-xl bg-plug-accent text-plug-dark font-extrabold text-xs" onClick={() => onNavigate('mfa')}>
            Set it up (2 minutes)
          </button>
        )}
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/mfa/step-up', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ code }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.error || 'That code did not work.');
        setCode('');
        return;
      }
      adoptToken(json.data.token); // refreshes the session; mfaVerified becomes true
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-5 rounded-2xl border border-plug-border bg-plug-card text-sm space-y-3">
      <div className="flex items-center gap-2 font-bold text-white"><ShieldCheck className="w-4 h-4 text-plug-accent" /> Confirm it’s you</div>
      <p className="text-xs text-slate-400">Enter the 6-digit code from your authenticator app to continue.</p>
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      <div className="flex gap-2">
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          aria-label="Authentication code"
          className="flex-1 min-w-0 px-4 py-3 bg-slate-900/90 border border-slate-800 rounded-xl text-center text-lg tracking-[0.35em] font-mono text-slate-100 focus:outline-none focus:border-plug-accent"
        />
        <button disabled={busy || code.length !== 6} className="px-5 py-3 bg-plug-accent text-plug-dark font-extrabold text-sm rounded-xl disabled:opacity-50">
          Verify
        </button>
      </div>
    </form>
  );
};

export default MfaGate;
