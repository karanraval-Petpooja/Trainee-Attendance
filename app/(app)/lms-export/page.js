'use client';
// Export to LMS: trainees as the LMS "user import" file (Data + Instructions sheets, same columns as the template).
// Read-only: nothing in the app is changed.
import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '@/components/AppShell';
import { Empty, PageHeader, PageLoader, StatCard } from '@/components/ui';
import { useTrainees } from '@/lib/hooks';
import { fmtMedium } from '@/lib/dates';
import { traineeActiveOn } from '@/lib/status';

const HEADERS = ['Employee Code', 'Email', 'First Name', 'Last Name', 'Phone', 'Department', 'Designation', 'Roles', 'Manages Departments', 'Joining Date'];
const INSTRUCTIONS = [
  ['Column', 'Required', 'Example', 'Notes'],
  ['Employee Code', 'No', 'PP-1024', 'Optional. Must be unique where given. Leave blank for anyone without one — their temporary password is then Firstname@123.'],
  ['Email', 'Yes', 'rahul.sharma@petpooja.com', 'Work email. Must be unique.'],
  ['First Name', 'Yes', 'Rahul', ''],
  ['Last Name', 'Yes', 'Sharma', ''],
  ['Phone', 'No', '+91 98765 43210', ''],
  ['Department', 'No', 'Operations', 'The department this person belongs to, by name. A department that does not exist yet is created.'],
  ['Designation', 'No', 'Team Lead', 'Job title, by name. A designation that does not exist yet is created.'],
  ['Roles', 'Yes', 'Employee', 'One or more role names, comma separated. e.g. "Employee" or "Manager, Employee". Roles are never created — they must already exist.'],
  ['Manages Departments', 'No', 'Engineering, Quality', 'Only for managers. Comma-separated department names this person manages. Different from the department they belong to.'],
  ['Joining Date', 'No', '2026-04-01', 'Format YYYY-MM-DD.'],
  [],
  ['', '', '', 'Enter your data from row 2 onward on the "Data" sheet.'],
  ['', '', '', 'Maximum 5,000 rows per upload.'],
];

// "Patel Nishit Maheshkumar" → First "Patel", Last "Nishit Maheshkumar"; a one-word name repeats as the last name
function splitName(full) {
  const parts = String(full || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (!parts.length) return ['', ''];
  if (parts.length === 1) return [parts[0], parts[0]];
  return [parts[0], parts.slice(1).join(' ')];
}
const workEmail = (t) => (t.official_email || '').trim().toLowerCase();

export default function LmsExportPage() {
  const { profile, now, showToast } = useApp();
  const isManager = profile.role === 'manager';
  const { trainees, batches, loading } = useTrainees(isManager ? { includeInactive: true } : { includeInactive: true, trainerId: profile.id });
  const [show, setShow] = useState('training');   // training | upcoming | all
  const [batchId, setBatchId] = useState('all');
  const [doj, setDoj] = useState('all');
  const [q, setQ] = useState('');
  const [role, setRole] = useState('Employee');
  const [usePersonal, setUsePersonal] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  const pool = useMemo(() => trainees.filter((t) => !t.deleted_at && t.status === 'active'
    && (show === 'all' || (show === 'training' ? traineeActiveOn(t, now.date) : t.joining_date > now.date))), [trainees, show, now.date]);
  const dojs = useMemo(() => [...new Set(pool.map((t) => t.joining_date).filter(Boolean))].sort().reverse(), [pool]);
  const rows = pool.filter((t) => (batchId === 'all' || (batchId === 'none' ? !t.batch_id : t.batch_id === batchId))
    && (doj === 'all' || t.joining_date === doj)
    && [t.name, t.employee_code, t.official_email, t.personal_email, t.phone].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (b.joining_date || '').localeCompare(a.joining_date || '') || a.name.localeCompare(b.name));

  const emailOf = (t) => workEmail(t) || (usePersonal ? (t.personal_email || '').trim().toLowerCase() : '');
  const picked = selected.size ? rows.filter((t) => selected.has(t.id)) : rows;
  const noEmail = picked.filter((t) => !emailOf(t));
  const dupEmail = (() => {
    const seen = {}; const d = new Set();
    picked.forEach((t) => { const e = emailOf(t); if (!e) return; if (seen[e]) { d.add(e); } seen[e] = true; });
    return d;
  })();
  const exportable = picked.filter((t) => emailOf(t) && !dupEmail.has(emailOf(t)));

  const allShown = rows.length > 0 && rows.every((t) => selected.has(t.id));
  const toggleAll = () => setSelected((s) => { const n = new Set(s); if (allShown) rows.forEach((t) => n.delete(t.id)); else rows.forEach((t) => n.add(t.id)); return n; });
  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const download = async () => {
    if (!exportable.length) { showToast('Nobody to export. Every person needs a work email.', 'error'); return; }
    if (exportable.length > 5000) { showToast('The LMS takes at most 5,000 rows per upload. Narrow the filters.', 'error'); return; }
    if (!role.trim()) { showToast('Enter the LMS role, e.g. Employee.', 'error'); return; }
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const data = wb.addWorksheet('Data');
      data.addRow(HEADERS);
      exportable.forEach((t) => {
        const [first, last] = splitName(t.name);
        data.addRow([t.employee_code || '', emailOf(t), first, last, t.phone || '', t.department || '', t.designation || '',
          role.trim(), '', t.joining_date || '']);
      });
      data.getRow(1).font = { bold: true };
      data.columns.forEach((c, i) => { c.width = [14, 32, 16, 20, 16, 22, 24, 12, 20, 13][i]; c.numFmt = '@'; });  // plain text, so codes and dates stay as typed
      const ins = wb.addWorksheet('Instructions');
      INSTRUCTIONS.forEach((r) => ins.addRow(r));
      ins.getRow(1).font = { bold: true };
      ins.columns = [{ width: 22 }, { width: 10 }, { width: 28 }, { width: 90 }];
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url; a.download = `LMS_user_import_${now.date}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      const left = picked.length - exportable.length;
      showToast(`${exportable.length} people exported for the LMS${left ? ` · ${left} left out (no or duplicate work email)` : ''}.`);
    } catch (e) { showToast(e.message, 'error'); }
    setBusy(false);
  };

  if (loading) return <PageLoader />;
  return (
    <div className="space-y-5">
      <PageHeader title="Export to LMS" subtitle="Download trainees in the LMS user-import format (Data + Instructions sheets). Nothing in the app is changed."
        actions={<button className="btn-primary" onClick={download} disabled={busy || !exportable.length}><Download size={16} />{busy ? 'Preparing…' : `Download for LMS (${exportable.length})`}</button>} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={selected.size ? 'Selected' : 'In this view'} value={picked.length} tone="slate" />
        <StatCard label="Ready to export" value={exportable.length} tone="green" />
        <StatCard label="No work email" value={noEmail.length} tone={noEmail.length ? 'amber' : 'green'} hint={noEmail.length ? 'Left out of the file' : undefined} />
        <StatCard label="Duplicate email" value={dupEmail.size} tone={dupEmail.size ? 'red' : 'green'} hint={dupEmail.size ? 'Left out: the LMS needs unique emails' : undefined} />
      </div>

      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <label className="label" htmlFor="lx-q">Search</label>
          <Search size={16} className="absolute bottom-3 left-3.5 text-slate-400" />
          <input id="lx-q" className="input pl-10" placeholder="Name, E Code, email or mobile" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="lx-show">Who</label>
          <select id="lx-show" className="input" value={show} onChange={(e) => { setShow(e.target.value); setDoj('all'); setSelected(new Set()); }}>
            <option value="training">In training today</option><option value="upcoming">Joining soon</option><option value="all">All active trainees</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lx-batch">Batch</label>
          <select id="lx-batch" className="input" value={batchId} onChange={(e) => { setBatchId(e.target.value); setSelected(new Set()); }}>
            <option value="all">All batches</option><option value="none">No batch</option>
            {batches.filter((b) => b.status === 'active').map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lx-doj">DOJ</label>
          <select id="lx-doj" className="input" value={doj} onChange={(e) => { setDoj(e.target.value); setSelected(new Set()); }}>
            <option value="all">All DOJs</option>
            {dojs.map((d) => <option key={d} value={d}>{fmtMedium(d)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lx-role">LMS role</label>
          <input id="lx-role" className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Employee" />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 lg:col-span-6">
          <input type="checkbox" className="h-4 w-4 accent-ink-800" checked={usePersonal} onChange={(e) => setUsePersonal(e.target.checked)} />
          Use the personal email when there is no official email
        </label>
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-sm">
          <span className="font-semibold text-slate-700">{rows.length} trainee{rows.length === 1 ? '' : 's'}{selected.size ? ` · ${selected.size} selected (only these are exported)` : ' · all of them are exported'}</span>
          {selected.size > 0 && <button className="btn-ghost btn-sm" onClick={() => setSelected(new Set())}>Clear selection</button>}
        </div>
        {rows.length === 0 ? <Empty title="No trainees here">Change the filters above.</Empty> : (
          <div className="table-wrap max-h-[65vh] overflow-y-auto">
            <table className="tbl">
              <thead className="sticky top-0 z-10"><tr>
                <th className="w-10"><input type="checkbox" className="h-4 w-4 accent-ink-800" checked={allShown} onChange={toggleAll} aria-label="Select all shown" /></th>
                {HEADERS.filter((h) => h !== 'Manages Departments').map((h) => <th key={h}>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((t) => {
                  const [first, last] = splitName(t.name);
                  const e = emailOf(t);
                  const problem = !e ? 'No work email' : dupEmail.has(e) ? 'Duplicate email' : '';
                  return (
                    <tr key={t.id} className={problem ? 'bg-amber-50/50' : ''}>
                      <td><input type="checkbox" className="h-4 w-4 accent-ink-800" checked={selected.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Select ${t.name}`} /></td>
                      <td className="text-slate-600">{t.employee_code || '—'}</td>
                      <td className="text-xs">{e || <span className="font-semibold text-amber-700">{problem}</span>}{e && problem && <div className="font-semibold text-red-600">{problem}</div>}{e && !workEmail(t) && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-semibold text-amber-700">personal</span>}</td>
                      <td className="font-semibold text-slate-800">{first}</td>
                      <td className="text-slate-800">{last}</td>
                      <td className="text-slate-600">{t.phone || '—'}</td>
                      <td className="text-slate-600">{t.department || '—'}</td>
                      <td className="text-slate-600">{t.designation || '—'}</td>
                      <td className="text-slate-600">{role || '—'}</td>
                      <td className="text-slate-600">{t.joining_date || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="text-xs text-slate-400">First Name = first word of the name, Last Name = the rest (a one-word name is used for both). Manages Departments is left blank. Joining Date is the DOJ (YYYY-MM-DD).</p>
    </div>
  );
}
