'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { sb } from '@/lib/supabase';
import AuthFrame from '@/components/AuthFrame';
import { ErrorText, Spinner } from '@/components/ui';

// Opened from the reset email. Works with every kind of link Supabase sends:
//   #access_token=…&type=recovery   (older links)
//   ?code=…                         (newer links)
//   ?token_hash=…&type=recovery     (custom email template)
// and shows a clear message when the link has expired or was already used.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [state, setState] = useState('checking'); // checking | ready | invalid | done
  const [linkError, setLinkError] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const client = sb();
    const ok = () => { if (alive) setState('ready'); };
    const bad = (msg) => { if (alive) { setLinkError(msg); setState('invalid'); } };
    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (session && event === 'SIGNED_IN')) ok();
    });

    (async () => {
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
      const q = url.searchParams;
      // The link itself carries an error (expired, already used, opened by an email scanner…)
      const errCode = hash.get('error_code') || q.get('error_code') || hash.get('error') || q.get('error');
      if (errCode) {
        const desc = hash.get('error_description') || q.get('error_description') || '';
        bad(/expired|invalid|otp/i.test(`${errCode} ${desc}`)
          ? 'This reset link has expired or was already used. Send a new one below.'
          : (desc.replace(/\+/g, ' ') || 'This reset link is not valid. Send a new one below.'));
        return;
      }
      try {
        // the Supabase client may already have read the link by itself
        const { data: first } = await client.auth.getSession();
        if (first.session && (q.get('code') || q.get('token_hash') || hash.get('access_token'))) {
          window.history.replaceState(null, '', '/reset-password');
          ok(); return;
        }
        if (q.get('code')) {
          const { error } = await client.auth.exchangeCodeForSession(q.get('code'));
          if (error) { bad('This reset link has expired, was already used, or was opened in a different browser. Send a new one below and open it on this device.'); return; }
          window.history.replaceState(null, '', '/reset-password');
          ok(); return;
        }
        if (q.get('token_hash')) {
          const { error } = await client.auth.verifyOtp({ token_hash: q.get('token_hash'), type: q.get('type') || 'recovery' });
          if (error) { bad('This reset link has expired or was already used. Send a new one below.'); return; }
          window.history.replaceState(null, '', '/reset-password');
          ok(); return;
        }
        // #access_token links are picked up by the Supabase client itself
        const { data } = await client.auth.getSession();
        if (data.session) { ok(); return; }
        // give the client a moment to read the link, then decide
        setTimeout(async () => {
          const { data: again } = await client.auth.getSession();
          if (again.session) ok();
          else bad('Open this page from the reset link in your email. If the link did not work, send a new one below.');
        }, 1500);
      } catch {
        bad('Something went wrong with this link. Send a new one below.');
      }
    })();

    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (pw.length < 6) { setError('Use at least 6 characters.'); return; }
    if (pw !== confirm) { setError('The two passwords don’t match.'); return; }
    setLoading(true);
    const { error: err } = await sb().auth.updateUser({ password: pw });
    setLoading(false);
    if (err) {
      setError(/different from the old/i.test(err.message) ? 'Choose a password different from your old one.'
        : /session|jwt|expired/i.test(err.message) ? 'The reset session has expired. Send a new reset link.' : err.message);
      return;
    }
    setState('done');
    setTimeout(() => router.replace('/dashboard'), 1500);
  };

  return (
    <AuthFrame>
      <h1 className="text-3xl font-bold tracking-tight">Choose a new password</h1>
      {state === 'checking' && <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><Spinner size={16} />Checking your reset link…</p>}
      {state === 'invalid' && (
        <div className="mt-4 space-y-4">
          <ErrorText>{linkError}</ErrorText>
          <Link href="/forgot-password" className="btn-primary inline-flex w-full justify-center py-3">Send a new reset link</Link>
        </div>
      )}
      {state === 'done' && <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">Password changed ✓ Opening your dashboard…</p>}
      {state === 'ready' && (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div><label className="label" htmlFor="pw">New password</label><input id="pw" type={show ? 'text' : 'password'} className="input" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus /></div>
          <div><label className="label" htmlFor="pw2">Confirm new password</label><input id="pw2" type={show ? 'text' : 'password'} className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></div>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" className="h-4 w-4 accent-ink-800" checked={show} onChange={(e) => setShow(e.target.checked)} />Show password</label>
          <ErrorText>{error}</ErrorText>
          <button className="btn-primary w-full py-3" disabled={loading}>{loading && <Spinner size={16} />}Save password</button>
        </form>
      )}
      <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-ink-700 hover:underline">Back to sign in</Link>
    </AuthFrame>
  );
}
