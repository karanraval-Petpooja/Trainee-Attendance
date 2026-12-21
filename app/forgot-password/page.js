'use client';
import { useState } from 'react';
import Link from 'next/link';
import { sb } from '@/lib/supabase';
import AuthFrame from '@/components/AuthFrame';
import { ErrorText, Spinner } from '@/components/ui';

const CONTACT = 'Durgesh Shukla';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const address = email.trim().toLowerCase();
    // Only people who have an account in the app get a reset link
    try {
      const res = await fetch('/api/auth/check-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: address }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setLoading(false); setError(j.error || 'Could not check this email. Try again.'); return; }
      if (!j.exists) { setLoading(false); setError(`This email is not registered in Trainer Attendance. Please contact ${CONTACT} to get access.`); return; }
      if (!j.active) { setLoading(false); setError(`This account is not active. Please contact ${CONTACT}.`); return; }
    } catch {
      setLoading(false); setError('Could not check this email. Check your internet and try again.'); return;
    }
    const { error: err } = await sb().auth.resetPasswordForEmail(address, { redirectTo: `${window.location.origin}/reset-password` });
    setLoading(false);
    if (err) {
      // 429 = Supabase's email sending limit for the whole app has been reached (not this user's fault)
      const limited = err.status === 429 || /rate limit|too many|seconds/i.test(err.message);
      setError(limited
        ? `Reset emails are temporarily paused because too many were sent in the last hour. Please try again later, or contact ${CONTACT} to reset your password.`
        : err.message);
      return;
    }
    setSent(true);
  };

  return (
    <AuthFrame>
      <h1 className="text-3xl font-bold tracking-tight">Reset your password</h1>
      {sent ? (
        <div className="mt-4 space-y-3 text-sm text-slate-600">
          <p>A reset link has been sent to <b>{email.trim()}</b>. Open it on this device to choose a new password.</p>
          <p className="text-xs text-slate-500">Not in your inbox? Check Spam. The link works once and expires after about an hour.</p>
          <button type="button" className="text-sm font-semibold text-ink-700 hover:underline" onClick={() => setSent(false)}>Send again</button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <p className="text-sm text-slate-500">Enter your work email and we’ll send you a reset link. You can also ask your manager to reset it.</p>
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <ErrorText>{error}</ErrorText>
          <button className="btn-primary w-full py-3" disabled={loading}>{loading && <Spinner size={16} />}Send reset link</button>
        </form>
      )}
      <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-ink-700 hover:underline">Back to sign in</Link>
    </AuthFrame>
  );
}
