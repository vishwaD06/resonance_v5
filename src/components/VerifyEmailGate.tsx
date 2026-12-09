import React, { useEffect, useState } from 'react';
import { CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function VerifyEmailGate() {
  const { firebaseUser, resendVerificationEmail, refreshVerificationStatus, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const handleCheck = async () => {
    setChecking(true);
    setError(null);
    setFeedback(null);
    try {
      const verified = await refreshVerificationStatus();
      if (!verified) {
        setFeedback('Your email is still pending verification. Click the link in your inbox, then check again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check verification status.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setResending(true);
    setError(null);
    setFeedback(null);
    try {
      await resendVerificationEmail();
      setCooldown(45);
      setFeedback('A fresh verification link has been sent to your email.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification email right now.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-5rem)] nb-dot-bg py-16 px-6 flex items-center justify-center">
      <div className="max-w-lg w-full bg-white border-2 border-black nb-shadow-lg rounded-2xl p-8">
        <div className="w-12 h-12 rounded-xl bg-[#b7c6c2] border-2 border-black flex items-center justify-center mb-5">
          <MailCheck className="w-6 h-6 text-black" />
        </div>

        <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
          Step Required · Email Verification
        </p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-black mb-3">
          Verify your email to unlock Resonance
        </h1>
        <p className="text-sm font-medium text-black/80 leading-relaxed mb-6">
          We sent a verification link to{' '}
          <span className="font-bold text-black underline">{firebaseUser?.email}</span>. Every
          Resonance member confirms their inbox before entering the onboarding interview or
          matching pool.
        </p>

        {feedback && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#ffe17c] border-2 border-black text-xs font-bold text-black">
            {feedback}
          </div>
        )}

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#b7c6c2] border-2 border-black text-xs font-bold text-black">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="nb-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{checking ? 'Checking...' : "I've Verified My Email"}</span>
          </button>

          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={handleResend}
            className="nb-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend Link'}</span>
          </button>
        </div>

        <div className="mt-6 pt-5 border-t-2 border-black/15 flex items-center justify-between text-xs font-bold text-black/70">
          <span>Checked spam or promotions?</span>
          <button
            type="button"
            onClick={() => void logout()}
            className="text-black underline cursor-pointer"
          >
            Use another account
          </button>
        </div>
      </div>
    </div>
  );
}
