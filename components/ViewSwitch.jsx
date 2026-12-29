'use client';
// Top-bar switch for a manager who also trains (profiles.also_trainer): Manager view ⇄ Trainer view. Same login.
import { ArrowLeftRight } from 'lucide-react';
import { useApp } from './AppShell';

export default function ViewSwitch() {
  const { realProfile, viewAs, setViewAs } = useApp();
  if (!realProfile || realProfile.role !== 'manager' || !realProfile.also_trainer) return null;
  const to = viewAs === 'trainer' ? 'manager' : 'trainer';
  return (
    <button onClick={() => setViewAs(to)} title={`Switch to ${to} view`}
      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${viewAs === 'trainer' ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100' : 'border-slate-200 bg-white text-ink-800 hover:border-slate-300 hover:bg-slate-50'}`}>
      <ArrowLeftRight size={16} /><span className="hidden sm:inline">{to === 'trainer' ? 'Trainer view' : 'Manager view'}</span>
    </button>
  );
}
