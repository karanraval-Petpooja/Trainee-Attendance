'use client';
// Top-bar button for a person with a linked second account (manager ⇄ trainer).
import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { authFetch, sb } from '@/lib/supabase';
import { useApp } from './AppShell';
import { Spinner } from './ui';

export default function RoleSwitch() {
  const { profile, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  if (!profile?.linked_profile_id) return null;
  const to = profile.role === 'manager' ? 'Trainer' : 'Manager';
  const go = async () => {
    setBusy(true);
    try {
      const { token_hash } = await authFetch('/api/switch-role', { method: 'POST' });
      let { error } = await sb().auth.verifyOtp({ token_hash, type: 'magiclink' });
      if (error) ({ error } = await sb().auth.verifyOtp({ token_hash, type: 'email' }));
      if (error) throw error;
      window.location.href = '/dashboard';   // full reload: menus and data load for the other role
    } catch (e) {
      showToast(e.message || 'Could not switch', 'error');
      setBusy(false);
    }
  };
  return (
    <button onClick={go} disabled={busy} title={`Switch to your ${to.toLowerCase()} view`}
      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-ink-800 hover:border-slate-300 hover:bg-slate-50">
      {busy ? <Spinner size={16} /> : <ArrowLeftRight size={16} />}<span className="hidden sm:inline">{to} view</span>
    </button>
  );
}
