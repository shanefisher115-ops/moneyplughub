import React, { useState } from 'react';
import { useAuth, DEMO_MODE } from '../context/AuthContext';
import { Zap, Lock, Mail, ArrowRight, Shield, AlertCircle, KeyRound } from 'lucide-react';

interface LoginPageProps {
  onNavigate: (tab: string) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate }) => {
  const { login, loginAsGuest, pendingMfa, completeMfaLogin, cancelMfaLogin } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const goHome = (role?: string) => onNavigate(role === 'admin' ? 'admin' : 'dashboard');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const result = await login(email, password);
    setIsSubmitting(false);

    if (!result.success) {
      setError(result.error || 'Invalid credentials.');
      return;
    }
    if (result.mfaRequired) {
      setPassword('');
      return; // the code step renders below
    }
    goHome(result.role);
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    const result = await completeMfaLogin(code);
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error || 'Invalid code.');
      setCode('');
      return;
    }
    goHome(result.role);
  };

  if (pendingMfa) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-plug-card border border-plug-border rounded-3xl p-8 shadow-2xl">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-plug-accent/10 border border-plug-accent/30 text-plug-accent mx-auto flex items-center justify-center mb-3">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-black text-white">Two-step verification</h2>
            <p className="text-xs text-slate-400 mt-1">
              {useRecovery
                ? 'Enter one of the recovery codes you saved when you turned on two-step verification.'
                : 'Open your authenticator app and enter the 6-digit code for MoneyPlugHub.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleCodeSubmit} className="space-y-4">
            <input
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(useRecovery ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode={useRecovery ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              placeholder={useRecovery ? 'xxxxx-xxxxx' : '123456'}
              aria-label={useRecovery ? 'Recovery code' : 'Authentication code'}
              className="w-full px-4 py-3 bg-slate-900/90 border border-slate-800 rounded-xl text-center text-xl tracking-[0.4em] font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:border-plug-accent"
            />
            <button
              type="submit"
              disabled={isSubmitting || (!useRecovery && code.length !== 6)}
              className="w-full py-3.5 bg-plug-accent hover:bg-plug-accentHover text-plug-dark font-extrabold text-sm rounded-xl transition-all disabled:opacity-50"
            >
              {isSubmitting ? 'Verifying…' : 'Verify and sign in'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => { setUseRecovery(!useRecovery); setCode(''); setError(null); }}
              className="text-plug-accent font-semibold hover:underline"
            >
              {useRecovery ? 'Use authenticator code' : 'Use a recovery code'}
            </button>
            <button
              type="button"
              onClick={() => { cancelMfaLogin(); setCode(''); setError(null); }}
              className="text-slate-400 hover:text-slate-200"
            >
              Back to sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-plug-card border border-plug-border rounded-3xl p-8 shadow-2xl relative overflow-hidden">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-plug-accent/10 border border-plug-accent/30 text-plug-accent mx-auto flex items-center justify-center mb-3">
            <Zap className="w-6 h-6 fill-current" />
          </div>
          <h2 className="text-2xl font-black text-white">Sign In to MoneyPlugHub</h2>
          <p className="text-xs text-slate-400 mt-1">
            Access your referral links, commission balances, and payouts.
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full pl-10 pr-4 py-3 bg-slate-900/90 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-plug-accent transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-3 bg-slate-900/90 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-plug-accent transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 bg-plug-accent hover:bg-plug-accentHover text-plug-dark font-extrabold text-sm rounded-xl transition-all shadow-lg shadow-plug-accent/20 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-plug-dark border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                Sign In
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Demo-only shortcuts: hidden unless the build sets VITE_DEMO_MODE=true */}
        {DEMO_MODE && (
        <div className="mt-6 pt-6 border-t border-plug-border/60 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              loginAsGuest(false);
              onNavigate('overview');
            }}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500/20 via-cyan-500/20 to-pink-500/20 hover:from-emerald-500/30 hover:to-pink-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-black flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/10 cursor-pointer"
          >
            <Zap className="w-4 h-4 text-emerald-400 fill-current" />
            ✨ Instant Enter as Sovereign Creator (All 20 Realms Unlocked)
          </button>

          <button
            type="button"
            onClick={() => {
              loginAsGuest(true);
              onNavigate('admin');
            }}
            className="w-full py-2.5 px-3 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            👑 Instant Enter as Primary Auditor (Admin Mode)
          </button>
        </div>
        )}

        <div className="mt-6 text-center text-xs text-slate-400">
          Don't have an account yet?{' '}
          <button
            onClick={() => onNavigate('register')}
            className="text-plug-accent font-bold hover:underline"
          >
            Create one & get your link
          </button>
        </div>
      </div>
    </div>
  );
};

