'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowRightLeft, CheckCheck, ClipboardPaste, Download, RefreshCw, Flag, FileUp, Layers, Repeat, Undo2, Pencil, Plus, RotateCcw, Search, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { useApp } from '@/components/AppShell';
import { Empty, ErrorText, Modal, PageHeader, PageLoader, Spinner } from '@/components/ui';
import { useTrainees, useTrainers } from '@/lib/hooks';
import { authFetch, sb } from '@/lib/supabase';
import { addDays, fmtMedium } from '@/lib/dates';
import { EXIT_LABELS, isRetraining, notJoining, notJoiningReason, onRegister, openPeriod, periodsOf, sentToFloor, traineeActiveOn } from '@/lib/status';
import { parseTraineeRows } from '@/lib/parseTrainees';
import DossierImport from '@/components/trainees/DossierImport';
import RagModal, { canEditRag, RagChip } from '@/components/trainees/RagModal';
import BulkRagModal from '@/components/trainees/BulkRagModal';
import PeriodEditor from '@/components/trainees/PeriodEditor';
import LmsExport from '@/components/trainees/LmsExport';
import NhtFeedbackShare from '@/components/NhtFeedbackShare';
import { FEEDBACK_FORMS } from '@/lib/feedbackForms';
import '@/lib/status';

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

// Batches this user can put trainees into: manager → any active batch;
// trainer → batches they own or that have trainees currently with them
function usableBatches(batches, trainees, profile) {
  return batches.filter((b) => b.status === 'active' && (profile.role === 'manager' || b.trainer_id === profile.id
    || trainees.some((t) => t.batch_id === b.id && t.trainer_id === profile.id)));
}

function BatchSelect({ id, value, onChange, batches, trainees, trainerNames, allowNone = true }) {
  const { profile } = useApp();
  const list = usableBatches(batches, trainees, profile);
  return (
    <select id={id} className="input" value={value || ''} onChange={onChange}>
      {allowNone && <option value="">No batch</option>}
      {list.map((b) => <option key={b.id} value={b.id}>{b.code}{b.name ? ` · ${b.name}` : ''}{profile.role === 'manager' && b.trainer_id ? ` (${trainerNames[b.trainer_id] || 'trainer'})` : ''}</option>)}
    </select>
  );
}

// Trainer history of one trainee
function TrainerHistory({ t, trainerNames }) {
  const { profile } = useApp();
  const list = t._assign?.length ? t._assign : [{ trainer_id: t.trainer_id, start_date: t.joining_date, end_date: null, purpose: t._batch?.purpose || 'NHT' }];
  return (
    <ol className="space-y-1.5 text-sm">
      {list.map((a, i) => (
        <li key={a.id || i} className="flex flex-wrap items-center gap-2">
          {i > 0 && <ArrowRight size={13} className="text-slate-400" />}
          <span className="font-semibold text-slate-800">{a.trainer_id === profile.id ? 'You' : trainerNames[a.trainer_id] || 'Trainer'}</span>
          <span className="rounded bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-700">{a.purpose}</span>
          <span className="text-slate-500">{fmtMedium(a.start_date)} → {a.end_date ? fmtMedium(a.end_date) : 'now'}</span>
        </li>
      ))}
    </ol>
  );
}

// Switch selected trainees (all / half a batch / one) to another trainer from a date
function SwitchTrainer({ items, title, trainers, trainerNames, onClose, onDone }) {
  const { now, profile } = useApp();
  const [trainerId, setTrainerId] = useState('');
  const [from, setFrom] = useState(now.date);
  const [purpose, setPurpose] = useState('Sales Training');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const currentNames = [...new Set(items.map((t) => (t.trainer_id === profile.id ? 'You' : trainerNames[t.trainer_id] || 'Not assigned')))].join(', ');
  const save = async () => {
    if (!trainerId) { setError('Choose the new trainer.'); return; }
    setSaving(true);
    setError('');
    const { data, error: err } = await sb().rpc('transfer_trainees', { p_trainees: items.map((t) => t.id), p_trainer: trainerId, p_from: from, p_purpose: purpose });
    setSaving(false);
    if (err) { setError(err.message); return; }
    onDone(`${data} trainee${data === 1 ? '' : 's'} switched to ${trainerNames[trainerId]} from ${fmtMedium(from)}.`);
    onClose();
  };
  return (
    <Modal title={title || `Switch ${items.length} trainee${items.length === 1 ? '' : 's'} to another trainer`} onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={16} />}Switch trainer</button></>}>
      <ul className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">
        {items.map((t) => <li key={t.id} className="py-0.5">{t.name}{t._batch ? <span className="text-slate-400"> · {t._batch.code}</span> : null}</li>)}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Currently with: {currentNames}. Only the trainees listed here move; the rest of their batch stays as it is.</p>
      <div className="mt-4 space-y-4">
        <div>
          <label className="label" htmlFor="sw-trainer">New trainer</label>
          <select id="sw-trainer" className="input" value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">Choose trainer</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sw-from">New trainer takes over from</label>
          <input id="sw-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          {from && <p className="mt-1.5 text-xs text-slate-500">Days up to {fmtMedium(addDays(from, -1))} stay with the current trainer. From {fmtMedium(from)} these trainees appear on the new trainer’s register, calendar and sheet.</p>}
        </div>
        <div>
          <label className="label" htmlFor="sw-purpose">Training</label>
          <input id="sw-purpose" className="input" list="purpose-list" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          <datalist id="purpose-list">{['NHT', 'Sales Training', 'Product Training', 'Refresher Training'].map((p) => <option key={p} value={p} />)}</datalist>
        </div>
      </div>
      <div className="mt-4"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

function NewBatch({ trainers, batches, onClose, onDone }) {
  const { profile, settings, now } = useApp();
  const isManager = profile.role === 'manager';
  const [trainerId, setTrainerId] = useState(isManager ? '' : profile.id);
  const [start, setStart] = useState(now.date);
  const [purpose, setPurpose] = useState('NHT');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const prefix = settings.batch_prefix || 'NHT';
  const max = batches.reduce((n, b) => { const m = b.code.match(new RegExp(`^${prefix}(\\d+)$`)); return m ? Math.max(n, +m[1]) : n; }, 0);
  const nextCode = `${prefix}${String(max + 1).padStart(2, '0')}`;
  const save = async () => {
    if (!trainerId) { setError('Choose the trainer.'); return; }
    setSaving(true);
    setError('');
    const { data, error: err } = await sb().rpc('create_batch', { p_trainer: trainerId, p_start: start, p_purpose: purpose, p_name: name || null });
    setSaving(false);
    if (err) { setError(err.message); return; }
    onDone(`Batch ${data?.code || ''} created. Add trainees to it with Paste from Excel, Add Trainee, or Move to batch.`, data?.id);
    onClose();
  };
  return (
    <Modal title="New batch" onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={16} />}Create batch</button></>}>
      <div className="rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-800">The code is generated automatically. Next: <b>{nextCode}</b></div>
      <div className="mt-4 space-y-4">
        {isManager ? (
          <div>
            <label className="label" htmlFor="nb-trainer">Trainer</label>
            <select id="nb-trainer" className="input" value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
              <option value="">Choose trainer</option>
              {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        ) : <div className="text-sm text-slate-600">Trainer: <b>{profile.name}</b></div>}
        <div><label className="label" htmlFor="nb-start">Batch starts on</label><input id="nb-start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label className="label" htmlFor="nb-purpose">Training</label><input id="nb-purpose" className="input" list="purpose-list-nb" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          <datalist id="purpose-list-nb">{['NHT', 'Sales Training', 'Product Training', 'Refresher Training'].map((p) => <option key={p} value={p} />)}</datalist></div>
        <div><label className="label" htmlFor="nb-name">Label (optional)</label><input id="nb-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ahmedabad October joiners" /></div>
      </div>
      <div className="mt-4"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

// Summary card for the selected batch
function BatchPanel({ batch, members, trainerNames, isManager, onSwitchAll, onSelectAll, onUndoAll, onStatus }) {
  const { profile, now } = useApp();
  const live = members.filter((t) => !t.deleted_at);
  const inTraining = live.filter((t) => traineeActiveOn(t, now.date)).length;
  const byTrainer = live.reduce((m, t) => { const k = t.trainer_id || 'none'; m[k] = (m[k] || 0) + 1; return m; }, {});
  // Combined history: who had how many trainees, from when
  const segs = {};
  live.forEach((t) => (t._assign || []).forEach((a) => {
    const key = `${a.trainer_id}|${a.start_date}|${a.end_date || ''}|${a.purpose}`;
    (segs[key] ||= { ...a, count: 0 }).count += 1;
  }));
  const history = Object.values(segs).sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0));
  const name = (id) => (id === profile.id ? 'You' : trainerNames[id] || 'Not assigned');
  const canSwitch = isManager || live.some((t) => t.trainer_id === profile.id);
  return (
    <div className="panel p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Layers size={18} className="text-ink-500" />
            <span className="font-display text-2xl font-extrabold tracking-tight text-ink-900">{batch.code}</span>
            <span className="rounded bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-700">{batch.purpose}</span>
            {batch.status === 'closed' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">Closed</span>}
          </div>
          <div className="mt-1 text-sm text-slate-500">
            {batch.name ? `${batch.name} · ` : ''}Started {batch.start_date ? fmtMedium(batch.start_date) : '—'} by {name(batch.trainer_id)} · {inTraining} of {live.length} in training today
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSwitch && live.length > 0 && <button className="btn-secondary btn-sm" onClick={onSwitchAll}><Repeat size={14} />Switch whole batch</button>}
          {live.length > 0 && <button className="btn-secondary btn-sm" onClick={onSelectAll}>Select trainees to switch part</button>}
          {isManager && history.length > 0 && <button className="btn-ghost btn-sm" onClick={onUndoAll}><Undo2 size={14} />Undo last switch</button>}
          {isManager && (batch.status === 'active'
            ? <button className="btn-ghost btn-sm" onClick={() => onStatus('closed')}>Close batch</button>
            : <button className="btn-ghost btn-sm" onClick={() => onStatus('active')}>Reopen</button>)}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {Object.entries(byTrainer).map(([id, n]) => (
          <span key={id} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{name(id === 'none' ? null : id)}: {n} trainee{n === 1 ? '' : 's'} now</span>
        ))}
      </div>
      {history.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-xs font-semibold text-slate-500">Trainer history</div>
          <ul className="space-y-1 text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-800">{name(h.trainer_id)}</span>
                <span className="rounded bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-700">{h.purpose}</span>
                <span className="text-slate-500">{fmtMedium(h.start_date)} → {h.end_date ? fmtMedium(h.end_date) : 'now'} · {h.count} trainee{h.count === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Training periods of one trainee (e.g. trained → handed over → brought back)
function PeriodList({ t }) {
  const periods = periodsOf(t);
  return (
    <ol className="space-y-1.5 text-sm">
      {periods.map((p, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-ink-50 px-2 py-0.5 text-xs font-semibold text-ink-700">Period {i + 1}</span>
          <span className="text-slate-700">{fmtMedium(p.start)} → {p.end ? fmtMedium(p.end) : 'now'}</span>
          {p.reason && <span className="text-xs text-slate-500">{EXIT_LABELS[p.reason]}{p.reason === 'handover' && p.end ? ` on ${fmtMedium(addDays(p.end, 1))}` : ''}</span>}
        </li>
      ))}
    </ol>
  );
}

function TraineeForm({ initial, trainers, isManager, onClose, onSaved, batches, trainees, trainerNames }) {
  const { profile } = useApp();
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const isNew = !f.id;
  const multi = !isNew && periodsOf(initial).length > 1;

  const save = async () => {
    if (!clean(f.name) || !f.joining_date) { setError('Enter the trainee name and DOJ.'); return; }
    if (isManager && f.tcd_lwd && f.tcd_lwd < periodsOf(f).slice(-1)[0].start) { setError('TCD / LWD cannot be before the current training start date.'); return; }
    const becomesHandover = isManager && f.tcd_lwd && (f.exit_reason || 'handover') === 'handover'
      && !(initial.tcd_lwd === f.tcd_lwd && (initial.exit_reason || '') === 'handover');
    if (becomesHandover && !initial.rag) { setError('Mark RAG for this trainee before handover. Click the RAG chip in the list, then set the TCD.'); return; }
    setSaving(true);
    setError('');
    const row = {
      name: f.name.trim(), employee_code: clean(f.employee_code), department: clean(f.department),
      official_email: clean(f.official_email)?.toLowerCase() || null, personal_email: clean(f.personal_email)?.toLowerCase() || null,
      phone: clean(f.phone),
      reporting_manager: clean(f.reporting_manager),
      batch_id: f.batch_id || null,
    };
    // Trainer is chosen when adding. Later changes go through "Switch trainer" so history is kept.
    if (isNew) row.trainer_id = isManager ? (f.trainer_id || null) : profile.id;
    // DOJ, TCD and training status: managers only (trainers can set DOJ when adding a new trainee)
    if (isManager) {
      row.joining_date = f.joining_date;
      row.tcd_lwd = f.tcd_lwd || null;
      row.exit_reason = f.exit_reason || (f.tcd_lwd ? 'handover' : null);
    } else if (isNew) {
      row.joining_date = f.joining_date;
    }
    const { error: err } = isNew
      ? await sb().from('trainees').insert({ ...row, created_by: profile.id })
      : await sb().from('trainees').update(row).eq('id', f.id);
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSaved(isNew ? 'Trainee added.' : 'Trainee updated.');
    onClose();
  };

  return (
    <Modal title={isNew ? 'Add trainee' : 'Edit trainee'} onClose={onClose} wide
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={16} />}{isNew ? 'Add trainee' : 'Save changes'}</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="t-name">E Name</label><input id="t-name" className="input" value={f.name} onChange={set('name')} /></div>
        <div><label className="label" htmlFor="t-code">E Code</label><input id="t-code" className="input" value={f.employee_code || ''} onChange={set('employee_code')} placeholder="5601" /></div>
        <div><label className="label" htmlFor="t-phone">Mobile number</label><input id="t-phone" type="tel" className="input" value={f.phone || ''} onChange={set('phone')} placeholder="98765 43210" /></div>
        <div><label className="label" htmlFor="t-pmail">Personal email</label><input id="t-pmail" type="email" className="input" value={f.personal_email || ''} onChange={set('personal_email')} placeholder="name@gmail.com" /></div>
        <div><label className="label" htmlFor="t-omail">Official email</label><input id="t-omail" type="email" className="input" value={f.official_email || ''} onChange={set('official_email')} placeholder="name@petpooja.com" /><p className="mt-1 text-xs text-slate-400">Shown instead of the personal email once filled in.</p></div>
        <div>
          <label className="label" htmlFor="t-doj">DOJ</label>
          <input id="t-doj" type="date" className="input disabled:bg-slate-50 disabled:text-slate-500" value={f.joining_date || ''} onChange={set('joining_date')} disabled={!isManager && !isNew} />
          {!isManager && !isNew && <p className="mt-1 text-xs text-slate-400">Only a manager can change the DOJ.</p>}
        </div>
        <div><label className="label" htmlFor="t-rm">Reporting manager</label><input id="t-rm" className="input" value={f.reporting_manager || ''} onChange={set('reporting_manager')} placeholder="Handed over to after training" /></div>
        {isManager && (
          <>
            <div>
              <label className="label" htmlFor="t-exit">Training status{multi ? ' (current period)' : ''}</label>
              <select id="t-exit" className="input" value={f.exit_reason || ''} onChange={set('exit_reason')}>
                {Object.entries(EXIT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-tcd">TCD / LWD{multi ? ' (current period)' : ''}</label>
              <input id="t-tcd" type="date" className="input" value={f.tcd_lwd || ''} onChange={set('tcd_lwd')} />
              <p className="mt-1 text-xs text-slate-400">Last training day. To hand over, you can also use the Handover button.</p>
            </div>
          </>
        )}
        <div><label className="label" htmlFor="t-dept">Department</label><input id="t-dept" className="input" value={f.department || ''} onChange={set('department')} /></div>
        <div>
          <label className="label" htmlFor="t-batch">Batch</label>
          <BatchSelect id="t-batch" value={f.batch_id} onChange={set('batch_id')} batches={batches} trainees={trainees} trainerNames={trainerNames} />
        </div>
        {isManager && isNew && (
          <div>
            <label className="label" htmlFor="t-trainer">Trainer</label>
            <select id="t-trainer" className="input" value={f.trainer_id || ''} onChange={set('trainer_id')}>
              <option value="">{f.batch_id ? 'Batch’s trainer' : 'Not assigned'}</option>
              {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
      </div>
      {!isNew && (
        <div className="mt-4 rounded-xl border border-slate-200 p-3.5">
          <div className="mb-2 text-xs font-semibold text-slate-500">Trainer history <span className="font-normal">(use Switch trainer to change)</span></div>
          <TrainerHistory t={initial} trainerNames={trainerNames} />
        </div>
      )}
      {!isManager && <p className="mt-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">Handover to the reporting manager and TCD / LWD are set by your manager.</p>}
      {!isNew && (
        <div className="mt-4 rounded-xl border border-slate-200 p-3.5">
          <div className="mb-2 text-xs font-semibold text-slate-500">Training history</div>
          <PeriodList t={initial} />
          {isManager && <PeriodEditor trainee={initial} onSaved={(msg) => { onSaved(msg); onClose(); }} />}
        </div>
      )}
      <div className="mt-4"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

/** Manager only: hand over to reporting manager, or bring back for training. Works for one or many trainees. */
// Step 1 of the handover (trainer): training complete, trainees sent to the floor. Not final; the manager confirms.
// Feedback is MANDATORY: every trainee must have submitted the feedback form (it shows in the Feedback Report)
// before the trainer can confirm. Managers are not blocked.
function SentToFloorModal({ items, undo, onClose, onDone }) {
  const { now, profile, settings, showToast } = useApp();
  const isManager = profile.role === 'manager';
  const required = settings?.feedback_required !== false && !isManager;
  const [date, setDate] = useState(now.date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState('mark'); // mark → share (form shown)
  const [formId, setFormId] = useState('nht');
  const [done, setDone] = useState(null);     // trainee id → submitted?
  const [checking, setChecking] = useState(false);

  const check = async (refresh) => {
    setChecking(true);
    if (refresh) { try { await authFetch('/api/feedback-run', { method: 'POST' }); } catch { /* reading the sheet is optional */ } }
    const { data, error: e } = await sb().rpc('feedback_status_of', { p_trainees: items.map((t) => t.id) });
    setChecking(false);
    if (e) { setDone({}); return; }
    setDone(Object.fromEntries((data || []).map((r) => [r.trainee_id, r.done])));
    if (refresh) showToast('Feedback checked again.');
  };
  useEffect(() => { if (!undo) check(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pending = done ? items.filter((t) => !done[t.id]) : [];
  const blocked = required && !undo && (done === null || pending.length > 0);

  const run = async () => {
    if (blocked) return;
    setBusy(true); setError('');
    const { data, error: e } = await sb().rpc('trainer_mark_handover', { p_trainees: items.map((t) => t.id), p_date: undo ? null : date, p_undo: Boolean(undo) });
    setBusy(false);
    if (e) { setError(e.message.replace(/^.*?Feedback pending:/, 'Feedback pending:')); return; }
    if (undo) { onDone(`${data} trainee${data === 1 ? '' : 's'} back on your register.`); return; }
    try { await sb().rpc('set_trainee_feedback', { p_trainees: items.map((t) => t.id), p_status: 'taken' }); } catch { /* optional */ }
    onDone(`${data} trainee${data === 1 ? '' : 's'} marked as sent to the floor. Your manager will confirm the final handover.`);
  };

  if (step === 'share') {
    return (
      <Modal title="Share the feedback form" onClose={() => setStep('mark')} wide
        footer={<button className="btn-primary" onClick={() => { setStep('mark'); check(true); }}>Done, check again</button>}>
        <div className="mb-3 flex flex-wrap gap-2">
          {FEEDBACK_FORMS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFormId(f.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${formId === f.id ? 'border-ink-800 bg-ink-800 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{f.label}</button>
          ))}
        </div>
        <NhtFeedbackShare key={formId} compact formId={formId} />
        <p className="mt-3 text-xs text-slate-500">Show the QR on screen so everyone scans it, or send the link to the batch. When they have submitted, press “Done, check again”.</p>
      </Modal>
    );
  }
  return (
    <Modal title={undo ? 'Undo “sent to floor”' : 'Training complete: sent to floor'} onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={run} disabled={busy || blocked}>{busy && <Spinner size={16} />}{undo ? 'Undo' : 'Confirm'}</button></>}>
      <p className="text-sm text-slate-600">{items.length === 1 ? <b>{items[0].name}</b> : <b>{items.length} trainees</b>}</p>
      {!undo && (
        <>
          <div className={`mt-4 rounded-xl border px-3.5 py-3 text-sm ${done === null ? 'border-slate-200 bg-slate-50 text-slate-600' : pending.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            {done === null ? <span className="flex items-center gap-2"><Spinner size={14} />Checking feedback…</span>
              : pending.length === 0 ? <b>✓ Feedback submitted by {items.length === 1 ? 'this trainee' : `all ${items.length} trainees`}</b>
                : (
                  <>
                    <div className="font-semibold">{required ? 'Feedback is required before Training complete' : 'Feedback not submitted yet'}</div>
                    <div className="mt-1 text-xs">Pending ({pending.length}): {pending.map((t) => t.name).join(', ')}</div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button type="button" className="btn-primary btn-sm" onClick={() => setStep('share')}>Share feedback form</button>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => check(true)} disabled={checking}>{checking && <Spinner size={14} />}Check again</button>
                    </div>
                    <p className="mt-2 text-[11px] text-amber-800">Filled it but still pending? The name / email in the form may not match. Ask your manager to link it in the Feedback Report.</p>
                  </>
                )}
          </div>
          <label className="label mt-4" htmlFor="stf-date">Sent to the floor on</label>
          <input id="stf-date" type="date" className="input" max={now.date} value={date} onChange={(e) => setDate(e.target.value)} />
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-500">
            <li>This is <b>not the final handover</b>: the trainee stays in training until your manager confirms it.</li>
            <li>From the next day: no attendance needed, no handover / overdue reminders, no missed-attendance alerts.</li>
            <li>Your manager gets a notification to confirm. You can undo this until then.</li>
          </ul>
        </>
      )}
      {undo && <p className="mt-3 text-sm text-slate-600">They come back on your register and reminders start again.</p>}
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

function HandoverModal({ items: initialItems, mode, onClose, onDone, onSetRag, trainers = [], batches = [] }) {
  const { now, settings, showToast } = useApp();
  // Feedback check for a HANDOVER (also when the trainer never marked Training complete)
  const feedbackRequired = settings?.feedback_required !== false;
  const [fbDone, setFbDone] = useState(null);   // trainee id → submitted?
  const [fbChecking, setFbChecking] = useState(false);
  const [fbShare, setFbShare] = useState(false);
  const [fbForm, setFbForm] = useState('nht');
  const checkFeedback = async (refresh) => {
    setFbChecking(true);
    if (refresh) { try { await authFetch('/api/feedback-run', { method: 'POST' }); } catch { /* optional */ } }
    const { data, error: e } = await sb().rpc('feedback_status_of', { p_trainees: initialItems.map((t) => t.id) });
    setFbChecking(false);
    setFbDone(e ? {} : Object.fromEntries((data || []).map((x) => [x.trainee_id, x.done])));
    if (refresh) showToast('Feedback checked again.');
  };
  useEffect(() => { if (mode === 'handover' && feedbackRequired) checkFeedback(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Retraining: failed → new training period (optionally with another trainer / batch)
  const [retrainFrom, setRetrainFrom] = useState(addDays(now.date, 1));
  const [retrainTrainer, setRetrainTrainer] = useState('');
  const [retrainBatch, setRetrainBatch] = useState('');
  const [items, setItems] = useState(initialItems);
  const single = items.length === 1 ? items[0] : null;
  const floorDates = [...new Set(initialItems.map((t) => t.trainer_handover_date).filter(Boolean))];
  const [date, setDate] = useState(mode === 'handover' && floorDates.length === 1 ? floorDates[0] : now.date); // trainer's "sent to floor" date
  const [rm, setRm] = useState(single?.reporting_manager || '');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const isHandover = mode === 'handover';
  // Outcome when training ends: the same Training Status values as the Dossier sheet
  const [outcome, setOutcome] = useState('handover');
  const OUTCOMES = {
    handover: { label: 'Handover', done: 'handed over', button: 'Confirm handover', dateLabel: 'Last training day (TCD)' },
    failed: { label: 'Failed', done: 'updated', button: 'Confirm', dateLabel: 'Failed on (last day of this training)' },
    resigned: { label: 'Resigned', done: 'marked Resigned', button: 'Mark Resigned', dateLabel: 'Last working day (LWD)' },
    drop_out: { label: 'Drop out', done: 'marked Drop out', button: 'Mark Drop out', dateLabel: 'Last day attended (optional)', optional: true },
    service_not_required: { label: 'Service Not Required', done: 'marked Service Not Required', button: 'Mark Service Not Required', dateLabel: 'Last working day (LWD)' },
    offer_revoked: { label: 'Offer Revoked', done: 'marked Offer Revoked', button: 'Mark Offer Revoked', dateLabel: 'Last day attended (optional)', optional: true },
    doj_revised: { label: 'DOJ Revised', done: 'marked DOJ Revised', button: 'Mark DOJ Revised', dateLabel: 'Last day attended (optional)', optional: true },
  };
  const dateOptional = outcome !== 'handover' && outcome !== 'failed'; // not joining: off the attendance straight away, date only for records
  // Failed: 1st fail → Retraining; 2nd fail (already retrained once) → Not Certified, removed
  const failedBefore = (t) => periodsOf(t).some((p) => p.reason === 'retraining');
  const firstFail = items.filter((t) => !failedBefore(t));
  const secondFail = items.filter((t) => failedBefore(t));

  const fbPending = isHandover && outcome === 'handover' && feedbackRequired && fbDone ? items.filter((t) => !fbDone[t.id]) : [];
  // Handover only after the trainer marked "Training complete" (which itself needs the feedback)
  const needsComplete = settings?.handover_needs_training_complete !== false;
  const notComplete = isHandover && outcome === 'handover' && needsComplete
    ? items.filter((t) => { const ps = periodsOf(t); const start = ps[ps.length - 1].start; return !ps[ps.length - 1].end && !(t.trainer_handover_date && t.trainer_handover_date >= start); })
    : [];
  const fbBlocked = notComplete.length > 0;
  const missingRag = isHandover && outcome === 'handover' ? items.filter((t) => !t.rag && !periodsOf(t)[periodsOf(t).length - 1].end) : [];
  const setRagFor = (t) => onSetRag(t, (saved) => setItems((list) => list.map((x) => (x.id === t.id ? { ...x, ...saved } : x))));

  const run = async () => {
    if (!date && !(isHandover && dateOptional)) { setError('Choose a date.'); return; }
    if (missingRag.length) { setError(''); return; }
    if (fbBlocked) { setError(''); return; }
    setWorking(true);
    setError('');
    let done = 0;
    const skipped = [];
    for (const t of items) {
      const periods = periodsOf(t).map((p) => ({ ...p }));
      const last = periods[periods.length - 1];
      const row = {};
      if (isHandover && outcome === 'failed' && failedBefore(t)) {
        // 2nd fail → Not Certified: removed (off training attendance straight away)
        if (last.end || notJoiningReason(last.reason)) { skipped.push(`${t.name} (training already ended)`); continue; }
        if (date < last.start) { skipped.push(`${t.name} (retraining started ${fmtMedium(last.start)})`); continue; }
        last.end = date;
        last.reason = 'not_certified';
      } else if (isHandover && outcome === 'failed') {
        // 1st fail → Retraining: a new training period starts
        if (last.end || notJoiningReason(last.reason)) { skipped.push(`${t.name} (training already ended)`); continue; }
        if (date < last.start) { skipped.push(`${t.name} (training started ${fmtMedium(last.start)})`); continue; }
        if (!retrainFrom || retrainFrom <= date) { skipped.push(`${t.name} (retraining must start after ${fmtMedium(date)})`); continue; }
        last.end = date;
        last.reason = 'retraining';
        periods.push({ start: retrainFrom, end: null, reason: null });
        if (retrainBatch) row.batch_id = retrainBatch === 'none' ? null : retrainBatch;
      } else if (isHandover) {
        if (last.end || notJoiningReason(last.reason)) { skipped.push(`${t.name} (training already ended)`); continue; }
        if (date && date < last.start) { skipped.push(`${t.name} (training started ${fmtMedium(last.start)})`); continue; }
        last.end = date || null;
        last.reason = outcome;
        if (outcome === 'handover' && rm.trim()) row.reporting_manager = rm.trim();
      } else {
        if (notJoiningReason(last.reason)) {
          // undo Resigned / Drop Out / …: the same training period is open again (no new period)
          last.end = null;
          last.reason = null;
          row.status = 'active';
        } else {
          if (!last.end) { skipped.push(`${t.name} (still in training)`); continue; }
          if (date <= last.end) { skipped.push(`${t.name} (must be after ${fmtMedium(last.end)})`); continue; }
          periods.push({ start: date, end: null, reason: null });
          row.status = 'active';
        }
      }
      row.training_periods = periods;
      const { error: err } = await sb().from('trainees').update(row).eq('id', t.id);
      if (err) { skipped.push(`${t.name}: ${err.message}`); continue; }
      done += 1;
    }
    // Retraining with another trainer: switch them from the retraining start date (keeps trainer history)
    if (isHandover && outcome === 'failed' && retrainTrainer && done) {
      const ids = firstFail.filter((t) => !skipped.some((x) => x.startsWith(t.name))).map((t) => t.id);
      const { error: e2 } = await sb().rpc('transfer_trainees', { p_trainees: ids, p_trainer: retrainTrainer, p_from: retrainFrom, p_purpose: 'Retraining' });
      if (e2) skipped.push(`trainer switch: ${e2.message}`);
    }
    setWorking(false);
    if (skipped.length) {
      setError(`${done} updated. Skipped: ${skipped.join('; ')}`);
      onDone(null);
      return;
    }
    onDone(!isHandover ? `${done} trainee${done === 1 ? '' : 's'} back in training.`
      : outcome === 'failed' ? [firstFail.length && `${firstFail.length} moved to Retraining`, secondFail.length && `${secondFail.length} Not Certified (removed)`].filter(Boolean).join(' · ') + '.'
        : `${done} trainee${done === 1 ? '' : 's'} ${OUTCOMES[outcome].done}.`);
    onClose();
  };

  return (
    <Modal title={isHandover ? 'Training status: handover or end training' : 'Bring back for training'} onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className={outcome === 'handover' || !isHandover ? 'btn-primary' : 'btn-danger'} onClick={run} disabled={working || missingRag.length > 0 || fbBlocked}>{working && <Spinner size={16} />}{isHandover ? OUTCOMES[outcome].button : 'Bring back'}</button></>}>
      <p className="text-sm text-slate-600">{single ? <b>{single.name}</b> : <b>{items.length} trainees</b>}</p>
      {isHandover && (
        <fieldset className="mt-4">
          <legend className="label">Outcome</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(OUTCOMES).map(([k, o]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${outcome === k ? (k === 'handover' ? 'border-ink-700 bg-ink-50 text-ink-900' : 'border-red-400 bg-red-50 text-red-800') : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                <input type="radio" name="ho-outcome" className="accent-ink-800" checked={outcome === k}
                  onChange={() => { setOutcome(k); if (o.optional) setDate(''); else if (!date) setDate(now.date); }} />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="label mt-4" htmlFor="ho-date">{!isHandover ? 'Training restarts on' : OUTCOMES[outcome].dateLabel}</label>
      <input id="ho-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
      <p className="mt-1.5 text-xs text-slate-500">
        {!isHandover
          ? (date ? `They appear on their trainer's register again from ${fmtMedium(date)}. Their earlier attendance is kept.` : '')
          : outcome === 'failed' ? ''
            : dateOptional
              ? `Not joining: removed from training attendance straight away (register, alerts, monthly sheet). Status: ${OUTCOMES[outcome].label}. The date is only kept for records.`
              : outcome === 'handover'
                ? (date ? `They stay on the register up to ${fmtMedium(date)}. From ${fmtMedium(addDays(date, 1))} they disappear from attendance, and the monthly sheet shows "Handover to Reporting Manager" on that day.` : '')
                : (date ? `They stay on the register up to ${fmtMedium(date)}. From ${fmtMedium(addDays(date, 1))} they disappear from attendance. Status: ${OUTCOMES[outcome].label}.` : '')}
      </p>
      {notComplete.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800" role="alert">
          <div className="font-semibold">Waiting for the trainer to mark “Training complete”</div>
          <p className="mt-0.5 text-xs">Handover is possible only after the trainer marks Training complete (which needs the trainee’s feedback). Not marked yet: {notComplete.map((t) => t.name).join(', ')}.</p>
          <p className="mt-1 text-xs">The trainer is reminded automatically. To hand over the others now, close this, deselect these trainees and press Handover again.</p>
        </div>
      )}
      {isHandover && outcome === 'handover' && feedbackRequired && notComplete.length === 0 && (
        <div className={`mt-4 rounded-xl border px-3.5 py-3 text-sm ${fbDone === null ? 'border-slate-200 bg-slate-50 text-slate-600' : fbPending.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
          {fbDone === null ? <span className="flex items-center gap-2"><Spinner size={14} />Checking feedback…</span>
            : fbPending.length === 0 ? <b>✓ Feedback submitted by {items.length === 1 ? 'this trainee' : `all ${items.length} trainees`}</b>
              : (
                <>
                  <div className="font-semibold">Feedback not submitted ({fbPending.length}): {fbPending.map((t) => t.name).join(', ')}</div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button type="button" className="btn-primary btn-sm" onClick={() => setFbShare(true)}>Share feedback form</button>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => checkFeedback(true)} disabled={fbChecking}>{fbChecking && <Spinner size={14} />}Check again</button>
                  </div>
                  <p className="mt-2 text-xs text-amber-800">You can still confirm the handover. The trainer is reminded automatically every day until the feedback is filled.</p>
                </>
              )}
          {fbShare && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap gap-2">
                {FEEDBACK_FORMS.map((f) => (
                  <button key={f.id} type="button" onClick={() => setFbForm(f.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${fbForm === f.id ? 'border-ink-800 bg-ink-800 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{f.label}</button>
                ))}
              </div>
              <NhtFeedbackShare key={fbForm} compact formId={fbForm} />
              <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => { setFbShare(false); checkFeedback(true); }}>Done, check again</button>
            </div>
          )}
        </div>
      )}
      {missingRag.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800" role="alert">
          <div className="font-semibold">Mark RAG before handover</div>
          <p className="mt-0.5 text-xs">{missingRag.length === 1 ? 'This trainee has' : `${missingRag.length} trainees have`} no RAG yet. Click a name to set it, then confirm the handover.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {missingRag.map((t) => (
              <button key={t.id} onClick={() => setRagFor(t)} className="rounded-full border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100">{t.name} · Set RAG</button>
            ))}
          </div>
        </div>
      )}
      {isHandover && outcome === 'failed' && (
        <div className="mt-4 space-y-2 text-sm">
          {firstFail.length > 0 && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              <b>1st fail → Retraining:</b> {firstFail.map((t) => t.name).join(', ')}
            </div>
          )}
          {secondFail.length > 0 && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
              <b>2nd fail → Not Certified (removed):</b> {secondFail.map((t) => t.name).join(', ')}. They are taken off training attendance straight away.
            </div>
          )}
        </div>
      )}
      {isHandover && outcome === 'failed' && firstFail.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label text-xs" htmlFor="rt-from">Retraining starts on</label>
              <input id="rt-from" type="date" className="input" value={retrainFrom} min={date ? addDays(date, 1) : undefined} onChange={(e) => setRetrainFrom(e.target.value)} />
            </div>
            <div>
              <label className="label text-xs" htmlFor="rt-trainer">Trainer for retraining</label>
              <select id="rt-trainer" className="input" value={retrainTrainer} onChange={(e) => setRetrainTrainer(e.target.value)}>
                <option value="">Same trainer</option>
                {trainers.map((tr) => <option key={tr.id} value={tr.id}>{tr.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label text-xs" htmlFor="rt-batch">Batch for retraining</label>
              <select id="rt-batch" className="input" value={retrainBatch} onChange={(e) => setRetrainBatch(e.target.value)}>
                <option value="">Same batch</option>
                {batches.filter((b) => b.status === 'active').map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
              </select>
            </div>
          </div>
          <p className="mt-2 text-xs text-amber-900">They stay on training attendance: the failed training ends on {date ? fmtMedium(date) : '…'}, and retraining starts on {retrainFrom ? fmtMedium(retrainFrom) : '…'}. Earlier attendance is kept. Status shows “Retraining”.</p>
        </div>
      )}

      {isHandover && outcome === 'handover' && (
        <>
          <label className="label mt-4" htmlFor="ho-rm">Reporting manager</label>
          <input id="ho-rm" className="input" value={rm} onChange={(e) => setRm(e.target.value)} placeholder={single ? 'Who they are handed over to' : 'Leave blank to keep each trainee’s current one'} />
        </>
      )}
      <div className="mt-4"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

function BulkAdd({ trainers, isManager, onClose, onSaved, batches, trainees, trainerNames, defaultBatch }) {
  const { profile } = useApp();
  const [text, setText] = useState('');
  const [trainerId, setTrainerId] = useState(isManager ? '' : profile.id);
  const [batchId, setBatchId] = useState(defaultBatch || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const parsed = useMemo(() => parseTraineeRows(text), [text]);

  const save = async () => {
    if (!parsed.rows.length) { setError('Paste at least one row.'); return; }
    if (isManager && !trainerId && !batchId) { setError('Choose a batch or a trainer for these trainees.'); return; }
    setSaving(true);
    setError('');
    const { error: err } = await sb().from('trainees').insert(parsed.rows.map((r) => ({ ...r, trainer_id: isManager ? (trainerId || null) : profile.id, batch_id: batchId || null, created_by: profile.id })));
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSaved(`${parsed.rows.length} trainees added.`);
    onClose();
  };

  return (
    <Modal title="Add trainees from Excel" onClose={onClose} wide
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save} disabled={saving || !parsed.rows.length}>{saving && <Spinner size={16} />}Add {parsed.rows.length || ''} trainees</button></>}>
      <p className="text-sm text-slate-600">Copy rows from your attendance sheet starting at the <b>E Code</b> column and paste them below. The first 5 columns are used: E Code, E Name, DOJ, TCD / LWD, Reporting manager. Remarks like Resigned or Not Certified are picked up from the last column.</p>
      {!isManager && <p className="mt-2 text-xs text-slate-500">TCD / LWD and handover columns are ignored here. Your manager sets those.</p>}
      <div className="mt-4">
        <label className="label" htmlFor="b-batch">Batch</label>
        <BatchSelect id="b-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} batches={batches} trainees={trainees} trainerNames={trainerNames} />
      </div>
      {isManager && !batchId && (
        <div className="mt-4">
          <label className="label" htmlFor="b-trainer">Trainer</label>
          <select id="b-trainer" className="input" value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">Choose trainer</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}
      <textarea className="input mt-4 h-48 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'5393\tPrince Jagadish Singh\t06-Jul-26\tIn Training\tNabeel Ahmed\n5411\tRasamalla Steven\t06-Jul-26\t01-Sep-26\tA Rama Chary'} aria-label="Pasted rows" />
      {parsed.rows.length > 0 && (
        <div className="mt-3 max-h-40 overflow-auto rounded-xl border border-slate-200">
          <table className="tbl text-xs">
            <thead><tr><th>E Code</th><th>E Name</th><th>DOJ</th><th>TCD / LWD</th><th>Status</th><th>Reporting manager</th></tr></thead>
            <tbody>{parsed.rows.map((r, i) => (
              <tr key={i}><td>{r.employee_code || '—'}</td><td>{r.name}</td><td>{fmtMedium(r.joining_date)}</td><td>{isManager && r.tcd_lwd ? fmtMedium(r.tcd_lwd) : '—'}</td><td>{EXIT_LABELS[isManager ? (r.exit_reason || '') : '']}</td><td>{r.reporting_manager || '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {parsed.errors.length > 0 && <div className="mt-3"><ErrorText>{parsed.errors.slice(0, 5).join(' · ')}{parsed.errors.length > 5 ? ` · +${parsed.errors.length - 5} more` : ''}</ErrorText></div>}
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

function MoveToBatch({ items, batches, trainees, trainerNames, onClose, onDone }) {
  const [batchId, setBatchId] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setWorking(true);
    setError('');
    const ids = items.map((t) => t.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error: err } = await sb().from('trainees').update({ batch_id: batchId || null }).in('id', ids.slice(i, i + 100));
      if (err) { setError(err.message); setWorking(false); return; }
    }
    setWorking(false);
    onDone(batchId ? `${ids.length} trainee${ids.length === 1 ? '' : 's'} moved to the batch.` : `${ids.length} removed from their batch.`);
    onClose();
  };
  return (
    <Modal title={`Move ${items.length} trainee${items.length === 1 ? '' : 's'} to a batch`} onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={run} disabled={working}>{working && <Spinner size={16} />}Move</button></>}>
      <label className="label" htmlFor="mv-batch">Batch</label>
      <BatchSelect id="mv-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} batches={batches} trainees={trainees} trainerNames={trainerNames} />
      <p className="mt-2 text-xs text-slate-500">This only changes the batch code. Their trainer stays the same; use Switch trainer to change it from a date.</p>
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

// Permanent delete (manager): the trainee, attendance, trainer history and reminders are removed for good
function PermanentDelete({ items, onClose, onDone }) {
  const [working, setWorking] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setWorking(true); setError('');
    const ids = items.map((t) => t.id);
    let done = 0;
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error: err } = await sb().from('trainees').delete().in('id', ids.slice(i, i + 100)).select('id');
      if (err) { setError(err.message); setWorking(false); return; }
      done += (data || []).length;
    }
    setWorking(false);
    if (!done) { setError('Nothing was deleted. Run cleanup_deleted_removed.sql once in Supabase to allow permanent delete.'); return; }
    onDone(`${done} trainee${done === 1 ? '' : 's'} deleted permanently.`);
    onClose();
  };
  return (
    <Modal title={`Delete ${items.length} trainee${items.length === 1 ? '' : 's'} permanently?`} onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-danger" onClick={run} disabled={working || !sure}>{working && <Spinner size={16} />}Delete permanently</button></>}>
      <ul className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">
        {items.slice(0, 200).map((t) => <li key={t.id} className="py-0.5">{t.name}{t.employee_code ? <span className="text-slate-400"> · {t.employee_code}</span> : null}</li>)}
        {items.length > 200 && <li className="py-0.5 text-slate-400">+ {items.length - 200} more</li>}
      </ul>
      <div className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
        <b>This cannot be undone.</b> Their attendance, trainer history and reminders are removed too, and they disappear from the Monthly Sheet, History and Analytics.
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <input type="checkbox" className="h-4 w-4 accent-red-600" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        I understand, delete them permanently
      </label>
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

function BulkDelete({ items, onClose, onDone }) {
  const { profile } = useApp();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setWorking(true);
    setError('');
    const ids = items.map((t) => t.id);
    let done = 0;
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error: err } = await sb().from('trainees')
        .update({ deleted_at: new Date().toISOString(), deleted_by: profile.id, status: 'inactive' })
        .in('id', ids.slice(i, i + 100)).select('id');
      if (err) { setError(err.message); setWorking(false); return; }
      done += (data || []).length;
    }
    setWorking(false);
    onDone(`${done} trainee${done === 1 ? '' : 's'} deleted. Their attendance and reports are kept.`);
    onClose();
  };
  return (
    <Modal title={`Delete ${items.length} trainee${items.length === 1 ? '' : 's'}?`} onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-danger" onClick={run} disabled={working}>{working && <Spinner size={16} />}Delete</button></>}>
      <ul className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">
        {items.map((t) => <li key={t.id} className="py-0.5">{t.name}{t.employee_code ? <span className="text-slate-400"> · {t.employee_code}</span> : null}</li>)}
      </ul>
      <div className="mt-4 grid gap-2 text-sm">
        <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-red-800"><b>Removed from:</b> trainee list, daily register, calendar, dashboards and missed-day alerts.</div>
        <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-emerald-800"><b>Kept in:</b> Monthly Sheet, Excel downloads, Attendance History and Analytics. All their marked attendance stays.</div>
      </div>
      <p className="mt-3 text-xs text-slate-500">You can restore them later from the <b>Deleted</b> filter.</p>
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
    </Modal>
  );
}

export default function TraineesPage() {
  const { profile, now, showToast } = useApp();
  const isManager = profile.role === 'manager';
  // trainers given "all trainees" access (Trainers page switch) can SEE every batch; they still change only their own trainees
  const canSeeAll = isManager || !!profile.report_access;
  const mine = (t) => isManager || t.trainer_id === profile.id;
  const { trainees, batches, loading, reload } = useTrainees(canSeeAll ? { includeInactive: true, includeDeleted: true } : { includeInactive: true, includeDeleted: true, trainerId: profile.id });
  const { trainers } = useTrainers();
  const [switchItems, setSwitchItems] = useState(null); // { items, title }
  const [newBatch, setNewBatch] = useState(false);
  const [dossier, setDossier] = useState(false);
  const [ragFor, setRagFor] = useState(null);
  const trainerNames = useMemo(() => Object.fromEntries(trainers.map((t) => [t.id, t.name])), [trainers]);
  const [batchFilter, setBatchFilter] = useState('all');
  const [moveItems, setMoveItems] = useState(null);
  useEffect(() => {
    const b = new URLSearchParams(window.location.search).get('batch');
    if (b) { setBatchFilter(b); setShow('all'); }
  }, []);
  const trainerName = (id) => trainers.find((t) => t.id === id)?.name || 'Not assigned';
  const [q, setQ] = useState('');
  const [show, setShow] = useState('training');
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('show'); if (v) setShow(v); }, []); // e.g. ?show=awaiting
  const [trainerFilter, setTrainerFilter] = useState(() => (profile.role !== 'manager' && profile.report_access ? profile.id : 'all'));
  const [permanent, setPermanent] = useState(null);
  const [dojFilter, setDojFilter] = useState('all');
  const [form, setForm] = useState(null);
  const [bulk, setBulk] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [handover, setHandover] = useState(null); // { items, mode }
  const [floor, setFloor] = useState(null); // trainer step: { items, undo }
  const [bulkRag, setBulkRag] = useState(null); // selected trainees for bulk RAG
  const [lmsExport, setLmsExport] = useState(false);
  const [fetchingCodes, setFetchingCodes] = useState(false);
  // Fill missing E Codes from Contact Details (email, or name + DOJ)
  const fetchCodes = async () => {
    setFetchingCodes(true);
    const { data, error } = await sb().rpc('fill_trainee_codes');
    setFetchingCodes(false);
    if (error) { showToast(error.message, 'error'); return; }
    const n = (data || []).length;
    showToast(n ? `${n} E Code${n === 1 ? '' : 's'} filled from Contact Details: ${(data || []).slice(0, 5).map((x) => `${x.trainee} (${x.e_code})`).join(', ')}${n > 5 ? '…' : ''}` : 'No new E Codes found in Contact Details.');
    if (n) reload();
  };
  const [feedback, setFeedback] = useState({}); // trainee id → 'taken' | 'shared'
  const loadFeedback = () => sb().from('trainee_feedback').select('trainee_id, status').then(({ data }) => setFeedback(Object.fromEntries((data || []).map((f) => [f.trainee_id, f.status])))).catch(() => { });
  useEffect(() => { loadFeedback(); }, [trainees]);

  const stage = (t) => (t.deleted_at ? 'deleted' : t.status !== 'active' ? 'inactive' : onRegister(t, now.date) ? 'training'
    : notJoining(t) ? 'done' : t.joining_date > now.date ? 'upcoming' : 'done');
  // Status filter: a group (In training, Ended…) or one Training Status value ("exit:resigned")
  const isAwaiting = (t) => !t.deleted_at && t.status === 'active' && sentToFloor(t);
  const isOverdue = (t) => !t.deleted_at && t.status === 'active' && traineeActiveOn(t, now.date) && !sentToFloor(t)
    && !t.tcd_lwd && t.probable_handover_date && t.probable_handover_date < now.date;
  const inView = (t) => (show === 'all' ? !t.deleted_at
    : show === 'overdue' ? isOverdue(t)
      : show === 'awaiting' ? isAwaiting(t)
        : show === 'retraining' ? !t.deleted_at && t.status === 'active' && isRetraining(t)
          : show.startsWith('exit:') ? !t.deleted_at && t.status === 'active' && t.exit_reason === show.slice(5)
            : stage(t) === show);
  const filtered = trainees.filter((t) => inView(t)
    && (trainerFilter === 'all' || t.trainer_id === trainerFilter)
    && (dojFilter === 'all' || t.joining_date === dojFilter)
    && (batchFilter === 'all' || (batchFilter === 'none' ? !t.batch_id : t.batch_id === batchFilter))
    && ([t.name, t.employee_code, t.reporting_manager, t.track, t.official_email, t.personal_email, t.phone,
    t.joining_date, t.joining_date && fmtMedium(t.joining_date), t.joining_date && t.joining_date.split('-').reverse().join('-'),
    t.joining_date && t.joining_date.split('-').reverse().join('/')].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase()))
      // mobile: match digits only, so "98820 75833" or "9882075833" both work
      || (q.replace(/\D/g, '').length >= 3 && (t.phone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '')))));
  const counts = trainees.reduce((m, t) => ({ ...m, [stage(t)]: (m[stage(t)] || 0) + 1 }), {});

  const toggle = async (t) => {
    const next = t.status === 'active' ? 'inactive' : 'active';
    const patch = next === 'active' ? { status: next, deleted_at: null, deleted_by: null } : { status: next };
    const { error } = await sb().from('trainees').update(patch).eq('id', t.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast(next === 'inactive' ? 'Trainee removed from attendance.' : 'Trainee restored.');
    reload();
  };
  const visibleIds = filtered.filter(mine).map((t) => t.id);
  const selectedRows = trainees.filter((t) => selected.has(t.id));
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const toggleOne = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected((s) => {
    const n = new Set(s);
    if (allVisibleSelected) visibleIds.forEach((id) => n.delete(id)); else visibleIds.forEach((id) => n.add(id));
    return n;
  });
  const clearSelection = () => setSelected(new Set());
  const bulkStatus = async (status) => {
    const ids = selectedRows.map((t) => t.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await sb().from('trainees').update({ status }).in('id', ids.slice(i, i + 100));
      if (error) { showToast(error.message, 'error'); return; }
    }
    showToast(status === 'inactive' ? `${ids.length} removed from attendance.` : `${ids.length} restored.`);
    if (status === 'active') {
      for (let i = 0; i < ids.length; i += 100) await sb().from('trainees').update({ deleted_at: null, deleted_by: null }).in('id', ids.slice(i, i + 100));
    }
    clearSelection();
    reload();
  };

  const saved = (m) => { showToast(m); reload(); };
  const batch = batches.find((b) => b.id === batchFilter) || null;
  const batchMembers = batch ? trainees.filter((t) => t.batch_id === batch.id) : [];
  const batchCount = (id) => trainees.filter((t) => t.batch_id === id && !t.deleted_at).length;
  const undoSwitch = async (items) => {
    if (!window.confirm(`Undo the latest trainer switch for ${items.length} trainee${items.length === 1 ? '' : 's'}?`)) return;
    const { data, error } = await sb().rpc('undo_trainee_transfer', { p_trainees: items.map((t) => t.id) });
    if (error) { showToast(error.message, 'error'); return; }
    showToast(data ? `Switch undone for ${data} trainee${data === 1 ? '' : 's'}.` : 'Nothing to undo.');
    clearSelection();
    reload();
  };
  const setBatchStatus = async (status) => {
    const { error } = await sb().from('batches').update({ status }).eq('id', batch.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast(status === 'closed' ? `${batch.code} closed.` : `${batch.code} reopened.`);
    reload();
  };
  const blank = { name: '', employee_code: '', official_email: '', personal_email: '', phone: '', joining_date: now.date, tcd_lwd: '', exit_reason: '', reporting_manager: '', department: '', trainer_id: isManager ? '' : profile.id, batch_id: batchFilter !== 'all' && batchFilter !== 'none' ? batchFilter : '' };

  return (
    <div className="space-y-5">
      <PageHeader title={isManager ? 'Trainees & batches' : 'My trainees & batches'} subtitle={`${counts.training || 0} in training today`}
        actions={(
          <>
            {isManager && <button data-tour="upload-dossier" className="btn-secondary" onClick={() => setDossier(true)}><FileUp size={16} />Upload Dossier sheet</button>}
            {isManager && <button className="btn-secondary" onClick={fetchCodes} disabled={fetchingCodes} title="Fill missing E Codes from Contact Details (by email, or name + DOJ)">{fetchingCodes ? <Spinner size={16} /> : <RefreshCw size={16} />}Fetch E Codes</button>}
            <button className="btn-secondary" onClick={() => setNewBatch(true)}><Layers size={16} />New Batch</button>
            <button className="btn-secondary" onClick={() => setBulk(true)}><ClipboardPaste size={16} />Paste from Excel</button>
            <button className="btn-secondary" onClick={() => setLmsExport(true)} title="Download the trainees shown (or ticked) in the LMS user-import format"><Download size={16} />Export to LMS</button>
            <button className="btn-primary" onClick={() => setForm(blank)}><Plus size={16} />Add Trainee</button>
          </>
        )} />

      <div className="flex flex-wrap items-start gap-2.5" role="tablist" aria-label="Batches">
        {(() => {
          const live = trainees.filter((t) => !t.deleted_at);
          const pick = (batchId, trainerId) => { setBatchFilter(batchId); setTrainerFilter(trainerId); clearSelection(); if (batchId !== 'all') setShow('all'); };
          const nameOf = (id) => (id === 'none' ? 'No trainer' : id === profile.id ? 'You' : trainerNames[id] || '—');
          const simple = (id, title, n) => {
            const active = batchFilter === id && trainerFilter === 'all';
            return (
              <button key={id} role="tab" aria-selected={active} onClick={() => pick(id, 'all')}
                className={`min-w-[120px] rounded-2xl border px-4 py-3 text-left transition-colors ${active ? 'border-ink-800 bg-ink-800 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'}`}>
                <div className="text-sm font-bold">{title}</div>
                <div className={`text-xs ${active ? 'text-ink-200' : 'text-slate-400'}`}>{n} trainee{n === 1 ? '' : 's'}</div>
              </button>
            );
          };
          const shown = batches.filter((b) => b.status === 'active' || b.id === batchFilter);
          return [
            simple('all', 'All trainees', live.length),
            ...shown.map((b) => {
              const members = live.filter((t) => t.batch_id === b.id);
              const byTrainer = {};
              members.forEach((t) => { const k = t.trainer_id || 'none'; byTrainer[k] = (byTrainer[k] || 0) + 1; });
              const groups = Object.entries(byTrainer).sort((x, y) => y[1] - x[1]);
              const batchActive = batchFilter === b.id && trainerFilter === 'all';
              const inBatch = batchFilter === b.id;
              return (
                <div key={b.id} className={`min-w-[210px] overflow-hidden rounded-2xl border bg-white ${inBatch ? 'border-ink-800 ring-1 ring-ink-800' : 'border-slate-200'}`}>
                  <button role="tab" aria-selected={batchActive} onClick={() => pick(b.id, 'all')}
                    className={`flex w-full items-baseline justify-between gap-3 px-4 py-2.5 text-left ${batchActive ? 'bg-ink-800 text-white' : 'hover:bg-slate-50'}`}>
                    <span>
                      <span className="text-sm font-bold">{b.code}</span>
                      {b.name && <span className={`ml-1.5 text-xs ${batchActive ? 'text-ink-200' : 'text-slate-400'}`}>{b.name}</span>}
                    </span>
                    <span className={`text-sm font-bold ${batchActive ? 'text-white' : 'text-slate-700'}`}>{members.length}</span>
                  </button>
                  {groups.length > 0 && (
                    <ul className="border-t border-slate-100 py-1">
                      {groups.map(([tid, c]) => {
                        const active = batchFilter === b.id && trainerFilter === tid;
                        return (
                          <li key={tid}>
                            <button onClick={() => pick(b.id, tid)} aria-pressed={active}
                              className={`flex w-full items-center justify-between gap-3 px-4 py-1 text-left text-xs ${active ? 'bg-ink-50 font-bold text-ink-800' : 'text-slate-600 hover:bg-slate-50'}`}>
                              <span className="truncate">{nameOf(tid)}</span>
                              <span className="font-semibold">{c}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            }),
            simple('none', 'No batch', live.filter((t) => !t.batch_id).length),
          ];
        })()}
        {batches.some((b) => b.status === 'closed') && (
          <select className="input w-auto shrink-0" value="" onChange={(e) => { if (e.target.value) { setBatchFilter(e.target.value); setShow('all'); } }} aria-label="Closed batches">
            <option value="">Closed batches…</option>
            {batches.filter((b) => b.status === 'closed').map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
          </select>
        )}
      </div>

      {batch && (
        <BatchPanel batch={batch} members={batchMembers} trainerNames={trainerNames} isManager={isManager}
          onSwitchAll={() => setSwitchItems({ items: batchMembers.filter((t) => !t.deleted_at && (isManager || t.trainer_id === profile.id)), title: `Switch ${batch.code} to another trainer` })}
          onSelectAll={() => { setShow('all'); setSelected(new Set(batchMembers.filter((t) => !t.deleted_at && mine(t)).map((t) => t.id))); }}
          onUndoAll={() => undoSwitch(batchMembers)}
          onStatus={setBatchStatus} />
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search name, E Code, mobile, email, DOJ or reporting manager" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search trainees" />
        </div>
        <select className="input sm:w-48" value={dojFilter} onChange={(e) => setDojFilter(e.target.value)} aria-label="DOJ">
          <option value="all">All DOJs</option>
          {Object.entries(trainees.filter((t) => t.joining_date && inView(t)
            && (trainerFilter === 'all' || t.trainer_id === trainerFilter)
            && (batchFilter === 'all' || (batchFilter === 'none' ? !t.batch_id : t.batch_id === batchFilter)))
            .reduce((m, t) => { m[t.joining_date] = (m[t.joining_date] || 0) + 1; return m; }, {}))
            .sort((a, b) => (a[0] < b[0] ? 1 : -1))
            .map(([d, n]) => <option key={d} value={d}>DOJ {fmtMedium(d)} ({n})</option>)}
        </select>
        <select className="input sm:w-44" value={batchFilter} onChange={(e) => { setBatchFilter(e.target.value); clearSelection(); }} aria-label="Batch">
          <option value="all">All batches</option>
          {trainees.some((t) => !t.deleted_at && !t.batch_id) && <option value="none">No batch</option>}
          {[...batches].sort((a, b) => (a.status === b.status ? (b.start_date || '').localeCompare(a.start_date || '') || b.code.localeCompare(a.code, undefined, { numeric: true }) : a.status === 'active' ? -1 : 1))
            .map((b) => {
              const n = trainees.filter((t) => t.batch_id === b.id && inView(t) && (trainerFilter === 'all' || t.trainer_id === trainerFilter)).length;
              return <option key={b.id} value={b.id}>{b.code}{b.status === 'closed' ? ' (closed)' : ''} ({n})</option>;
            })}
        </select>
        {canSeeAll && (
          <select className="input sm:w-52" value={trainerFilter} onChange={(e) => setTrainerFilter(e.target.value)} aria-label="Trainer">
            <option value="all">All trainers</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <select data-tour="status-filter" className="input sm:w-56" value={show} onChange={(e) => setShow(e.target.value)} aria-label="Status filter">
          <option value="training">In training ({counts.training || 0})</option>
          <option value="overdue">Overdue: past probable handover ({trainees.filter(isOverdue).length})</option>
          <option value="awaiting">Awaiting final handover: sent to floor ({trainees.filter(isAwaiting).length})</option>
          <option value="upcoming">Joining soon ({counts.upcoming || 0})</option>
          <option value="done">Handed over / ended ({counts.done || 0})</option>
          <optgroup label="By training status">
            <option value="retraining">Retraining ({trainees.filter((t) => !t.deleted_at && t.status === 'active' && isRetraining(t)).length})</option>
            {Object.entries(EXIT_LABELS).filter(([k]) => k).map(([k, label]) => (
              <option key={k} value={`exit:${k}`}>{k === 'handover' ? 'Handover' : label} ({trainees.filter((t) => !t.deleted_at && t.status === 'active' && t.exit_reason === k).length})</option>
            ))}
          </optgroup>
          <optgroup label="Other">
            <option value="inactive">Removed ({counts.inactive || 0})</option>
            <option value="deleted">Deleted, reports kept ({counts.deleted || 0})</option>
            <option value="all">All, except deleted ({trainees.filter((t) => !t.deleted_at).length})</option>
          </optgroup>
        </select>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-2xl bg-ink-900 px-4 py-3 text-sm text-white shadow-lg">
          <span className="font-semibold">{selected.size} selected</span>
          <button onClick={clearSelection} className="rounded-lg p-1 text-ink-200 hover:bg-white/10" aria-label="Clear selection"><X size={16} /></button>
          <div className="ml-auto flex flex-wrap gap-2">
            {isManager && <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => bulkStatus('inactive')}><UserX size={14} />Remove from attendance</button>}
            <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setSwitchItems({ items: selectedRows })}><Repeat size={14} />Switch trainer</button>
            {isManager && <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => undoSwitch(selectedRows)}><Undo2 size={14} />Undo switch</button>}
            <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setMoveItems(selectedRows)}><Layers size={14} />Move to batch</button>
            <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setBulkRag(selectedRows)}><Flag size={14} />Set RAG</button>
            {!isManager && <button className="btn btn-sm bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setFloor({ items: selectedRows.filter((t) => !t.exit_reason) })}><CheckCheck size={14} />Training complete</button>}
            {isManager && <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => bulkStatus('active')}><UserCheck size={14} />Restore</button>}
            {isManager && <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setHandover({ items: selectedRows, mode: 'handover' })}><ArrowRightLeft size={14} />Handover</button>}
            {isManager && <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setHandover({ items: selectedRows, mode: 'return' })}><RotateCcw size={14} />Bring back for training</button>}
            {isManager && show !== 'deleted' && show !== 'inactive' && <button className="btn btn-sm bg-red-600 text-white hover:bg-red-700" onClick={() => setConfirmDelete(selectedRows)}><Trash2 size={14} />Delete</button>}
            {isManager && (show === 'deleted' || show === 'inactive') && <button className="btn btn-sm bg-red-700 text-white hover:bg-red-800" onClick={() => setPermanent(selectedRows)}><Trash2 size={14} />Delete permanently</button>}
          </div>
        </div>
      )}

      <div className="panel overflow-hidden">
        {loading ? <PageLoader /> : filtered.length === 0 ? (
          <Empty title="No trainees here">Add trainees one by one, or paste rows straight from your Excel sheet.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr>
                <th className="w-10"><input type="checkbox" className="h-4 w-4 accent-ink-800" checked={allVisibleSelected} onChange={toggleAll} aria-label="Select all shown trainees" /></th>
                <th>E Code</th><th>E Name</th><th>Contact</th><th>Batch</th><th>DOJ</th><th>TCD / LWD</th><th>Reporting manager</th><th>Trainer now</th><th>RAG</th><th className="text-right">Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map((t) => (
                  <tr key={t.id} className={`${t.status !== 'active' ? 'opacity-60' : ''} ${selected.has(t.id) ? 'bg-ink-50' : ''}`}>
                    <td><input type="checkbox" className="h-4 w-4 accent-ink-800 disabled:opacity-30" checked={selected.has(t.id)} onChange={() => toggleOne(t.id)} disabled={!mine(t)} title={mine(t) ? undefined : 'Another trainer’s trainee (view only)'} aria-label={`Select ${t.name}`} /></td>
                    <td className="text-slate-600">{t.employee_code || '—'}</td>
                    <td>
                      <Link href={`/timeline?trainee=${t.id}`} className="font-semibold text-slate-800 hover:underline">{t.name}</Link>
                      {(t.track || t.designation) && <div className="text-xs text-slate-400">{[t.track, t.designation].filter(Boolean).join(' · ')}</div>}
                    </td>
                    <td className="text-xs">
                      {t.official_email ? <span className="text-slate-700">{t.official_email}</span>
                        : t.personal_email ? <span className="text-slate-500">{t.personal_email}<span className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-semibold text-amber-700">personal</span></span>
                          : <span className="text-slate-300">—</span>}
                      {t.phone && <div className="mt-0.5 font-medium text-slate-600">📞 {t.phone}</div>}
                    </td>
                    <td>{t._batch ? <span className="rounded-md bg-ink-50 px-2 py-0.5 text-xs font-bold text-ink-700">{t._batch.code}</span> : <span className="text-slate-300">—</span>}</td>
                    <td className="text-slate-600">{fmtMedium(t.joining_date)}</td>
                    <td className="text-slate-600">
                      {t.tcd_lwd ? fmtMedium(t.tcd_lwd) : EXIT_LABELS[t.exit_reason || '']}
                      {sentToFloor(t) && (
                        <>
                          <div className="text-xs font-semibold text-indigo-700">Sent to floor {fmtMedium(t.trainer_handover_date)} · awaiting manager</div>
                          <div className={`text-xs font-semibold ${feedback[t.id] === 'taken' ? 'text-emerald-700' : feedback[t.id] === 'shared' ? 'text-sky-700' : 'text-amber-700'}`}>
                            {feedback[t.id] === 'taken' ? 'Feedback taken ✓' : feedback[t.id] === 'shared' ? 'Feedback form shared' : 'Feedback not confirmed'}
                          </div>
                        </>
                      )}
                      {!sentToFloor(t) && !t.tcd_lwd && !t.exit_reason && t.probable_handover_date && (() => {
                        const left = Math.round((Date.parse(t.probable_handover_date) - Date.parse(now.date)) / 86400000);
                        return (
                          <div className={`text-xs font-semibold ${left < 0 ? 'text-red-600' : left <= 7 ? 'text-amber-700' : 'text-slate-400'}`}>
                            Probable {fmtMedium(t.probable_handover_date)}{left < 0 ? ` · overdue by ${-left} day${left === -1 ? '' : 's'}` : left === 0 ? ' · today' : left <= 7 ? ` · in ${left} day${left === 1 ? '' : 's'}` : ''}
                          </div>
                        );
                      })()}
                      {t.tcd_lwd && t.exit_reason && <div className="text-xs text-slate-400">{EXIT_LABELS[t.exit_reason]}</div>}
                      {isRetraining(t) && <div className="text-xs font-semibold text-amber-700">Retraining</div>}
                      {periodsOf(t).length > 1 && <div className="text-xs font-semibold text-ink-600">{openPeriod(t) ? 'Back in training' : 'Trained'} · {periodsOf(t).length} periods</div>}
                    </td>
                    <td className="text-slate-600">{t.reporting_manager || '—'}</td>
                    <td className="text-slate-600">
                      {t.trainer_id === profile.id ? 'You' : t.trainer_id ? (trainerNames[t.trainer_id] || trainerName(t.trainer_id))
                        : t.trainer_label ? <span title="Trainer from the Dossier sheet, not in the app">{t.trainer_label} <span className="text-xs text-slate-400">(not in app)</span></span>
                          : 'Not assigned'}
                      {t._assign?.length > 1 && <div className="text-xs text-slate-400">since {fmtMedium(t._assign[t._assign.length - 1].start_date)}</div>}
                    </td>
                    <td><RagChip rag={t.rag} onClick={canEditRag(t, profile) ? () => setRagFor(t) : undefined} /></td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {isManager && (openPeriod(t) && !notJoiningReason(t.exit_reason)
                          ? <button data-tour="handover" className="btn-ghost btn-sm" onClick={() => setHandover({ items: [t], mode: 'handover' })} title="Handover or another training status"><ArrowRightLeft size={14} />Handover</button>
                          : <button className="btn-ghost btn-sm" onClick={() => setHandover({ items: [t], mode: 'return' })} title="Bring back for training"><RotateCcw size={14} />Bring back</button>)}
                        {!isManager && mine(t) && !t.exit_reason && traineeActiveOn(t, now.date) && (sentToFloor(t)
                          ? <button className="btn-ghost btn-sm" onClick={() => setFloor({ items: [t], undo: true })} title="Undo sent to floor"><Undo2 size={14} />Undo</button>
                          : <button data-tour="training-complete" className="btn-ghost btn-sm text-emerald-700" onClick={() => setFloor({ items: [t] })} title="Training complete: sent to floor"><CheckCheck size={14} />Training complete</button>)}
                        {isManager && <button className="btn-ghost btn-sm" onClick={() => setForm({ ...t, tcd_lwd: t.tcd_lwd || '', exit_reason: t.exit_reason || '' })} aria-label={`Edit ${t.name}`}><Pencil size={14} /></button>}
                        {isManager && (
                          <button className="btn-ghost btn-sm" onClick={() => toggle(t)} aria-label={t.status === 'active' ? `Remove ${t.name}` : `Restore ${t.name}`} title={t.status === 'active' ? 'Remove from attendance' : 'Restore'}>
                            {t.status === 'active' ? <UserX size={14} className="text-red-600" /> : <UserCheck size={14} className="text-emerald-600" />}
                          </button>
                        )}
                        {isManager && !t.deleted_at && <button className="btn-ghost btn-sm" onClick={() => setConfirmDelete([t])} aria-label={`Delete ${t.name}`} title="Delete (reports are kept)"><Trash2 size={14} className="text-red-600" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && <TraineeForm initial={form} trainers={trainers} isManager={isManager} batches={batches} trainees={trainees} trainerNames={trainerNames} onClose={() => setForm(null)} onSaved={saved} />}
      {bulk && <BulkAdd trainers={trainers} isManager={isManager} batches={batches} trainees={trainees} trainerNames={trainerNames} defaultBatch={batch?.id} onClose={() => setBulk(false)} onSaved={saved} />}
      {moveItems && <MoveToBatch items={moveItems} batches={batches} trainees={trainees} trainerNames={trainerNames} onClose={() => setMoveItems(null)} onDone={(m) => { showToast(m); clearSelection(); reload(); }} />}
      {switchItems && <SwitchTrainer items={switchItems.items} title={switchItems.title} trainers={trainers} trainerNames={trainerNames} onClose={() => setSwitchItems(null)} onDone={(m) => { showToast(m); clearSelection(); reload(); }} />}
      {dossier && <DossierImport trainers={trainers} trainees={trainees} onClose={() => setDossier(false)} onDone={(m) => { showToast(m); reload(); }} />}
      {newBatch && <NewBatch trainers={trainers} batches={batches} onClose={() => setNewBatch(false)} onDone={(m, id) => { showToast(m); reload(); if (id) { setBatchFilter(id); setShow('all'); } }} />}
      {bulkRag && bulkRag.length > 0 && (
        <BulkRagModal items={bulkRag} onClose={() => setBulkRag(null)} onDone={(msg) => { if (msg) { showToast(msg); clearSelection(); } reload(); }} />
      )}
      {floor && floor.items.length > 0 && (
        <SentToFloorModal items={floor.items} undo={floor.undo} onClose={() => setFloor(null)}
          onDone={(msg) => { setFloor(null); clearSelection(); reload(); showToast(msg); }} />
      )}
      {handover && (
        <HandoverModal items={handover.items} mode={handover.mode} onClose={() => setHandover(null)} trainers={trainers} batches={batches}
          onSetRag={(t, done) => setRagFor({ ...t, _after: done })}
          onDone={(msg) => { if (msg) showToast(msg); clearSelection(); reload(); }} />
      )}
      {confirmDelete && (
        <BulkDelete items={confirmDelete} onClose={() => setConfirmDelete(null)}
          onDone={(msg) => { if (msg) showToast(msg); clearSelection(); reload(); }} />
      )}
      {lmsExport && <LmsExport items={selected.size ? selectedRows : filtered} selectedOnly={selected.size > 0} onClose={() => setLmsExport(false)} />}
      {permanent && <PermanentDelete items={permanent} onClose={() => setPermanent(null)} onDone={(m) => { showToast(m); clearSelection(); reload(); }} />}
      {/* last, so it opens on top of the handover dialog */}
      {ragFor && <RagModal trainee={ragFor} onClose={() => setRagFor(null)} onSaved={(saved) => { ragFor._after?.(saved); reload(); }} />}
    </div>
  );
}
