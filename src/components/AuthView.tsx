import React, { useState } from 'react';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthView() {
  const {
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    sendPasswordReset,
    sessionNotice,
    clearSessionNotice,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [persistence, setPersistence] = useState<'local' | 'session'>('local');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password). You can sign in immediately with Google below or enable Email/Password in your console.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Try signing in instead.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Incorrect email or password. Please check your credentials or reset your password.';
    }
    if (code === 'auth/weak-password') {
      return 'Please choose a stronger password (at least 8 characters).';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in popup was closed before finishing.';
    }
    if (code === 'auth/unauthorized-domain') {
      return `This domain (${window.location.hostname}) is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    }
    if (code === 'auth/popup-blocked') {
      return 'Sign-in popup was blocked by the browser. Allow popups for this site or use Email & Password below.';
    }
    return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    clearSessionNotice();

    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordReset(email);
        setInfo('Password reset link sent. Check your inbox and spam folder.');
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setError('Please enter your first name or display name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        await registerWithEmail(email, password, displayName, persistence);
      } else {
        await loginWithEmail(email, password, persistence);
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    clearSessionNotice();
    setBusy(true);
    try {
      await loginWithGoogle(persistence);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-5rem)] nb-dot-bg py-14 px-6 flex items-center justify-center">
      <div className="max-w-md w-full bg-white border-2 border-black nb-shadow-lg rounded-2xl p-8">
        <div className="mb-6">
          <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
            Verified Member Access
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-black">
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'signup'
                ? 'Create your profile'
                : 'Reset password'}
          </h1>
        </div>

        {sessionNotice && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#b7c6c2] border-2 border-black text-xs font-bold text-black">
            {sessionNotice}
          </div>
        )}

        {mode !== 'reset' && (
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#171e19] border-2 border-black rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfo(null);
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-[#ffe17c] text-black'
                  : 'text-white hover:text-[#ffe17c]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setInfo(null);
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#ffe17c] text-black'
                  : 'text-white hover:text-[#ffe17c]'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="nb-btn-secondary w-full py-3 px-4 text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-black" />
              <span>Continue with Google</span>
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-0.5 flex-1 bg-black/15" />
              <span className="text-xs font-bold text-black/60">or email &amp; password</span>
              <div className="h-0.5 flex-1 bg-black/15" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-bold text-black mb-1.5">
                First Name
              </label>
              <input
                id="auth-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Maya"
                className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/25"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-bold text-black mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-black absolute left-3.5 top-3" />
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/25"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-bold text-black mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-black absolute left-3.5 top-3" />
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/25"
                />
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-confirm" className="block text-xs font-bold text-black mb-1.5">
                Confirm Password
              </label>
              <input
                id="auth-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/25"
              />
            </div>
          )}

          {mode !== 'reset' && (
            <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={persistence === 'local'}
                onChange={(e) => setPersistence(e.target.checked ? 'local' : 'session')}
                className="mt-0.5 w-4 h-4 accent-black"
              />
              <span className="text-xs font-bold text-black/75 leading-relaxed">
                Keep me signed in on this device (uncheck for tab-only session).
              </span>
            </label>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#ffe17c] border-2 border-black text-xs font-bold text-black leading-relaxed">
              {error}
            </div>
          )}

          {info && (
            <div className="p-3 rounded-xl bg-[#b7c6c2] border-2 border-black text-xs font-bold text-black leading-relaxed">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="nb-btn-primary w-full py-3 px-4 text-sm font-bold cursor-pointer"
          >
            {busy
              ? mode === 'signup'
                ? 'Creating Account...'
                : mode === 'signin'
                  ? 'Signing In...'
                  : 'Sending Reset Link...'
              : mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                  ? 'Create Account & Verify Email'
                  : 'Send Reset Email'}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between text-xs font-bold text-black/70">
          {mode === 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfo(null);
              }}
              className="hover:text-black underline cursor-pointer"
            >
              Back to Sign In
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setError(null);
                setInfo(null);
              }}
              className="hover:text-black underline cursor-pointer"
            >
              Forgot password?
            </button>
          )}
          <span className="font-mono">In-memory tokens</span>
        </div>
      </div>
    </div>
  );
}
