'use client';
// "Export to LMS" on the Trainees & Batches page: the trainees shown (or ticked) as the LMS user-import file
// (Data + Instructions sheets, same columns as the LMS template). Read-only: nothing in the app changes.
import { useState } from 'react';
import { Download } from 'lucide-react';
import { useApp } from '@/components/AppShell';
import { Modal, Spinner } from '@/components/ui';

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

// "Patel Nishit Maheshkumar" → First "Patel", Last "Nishit Maheshkumar"; a one-word name is used for both
function splitName(full) {
  const parts = String(full || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (!parts.length) return ['', ''];
  return parts.length === 1 ? [parts[0], parts[0]] : [parts[0], parts.slice(1).join(' ')];
}

export default function LmsExport({ items, selectedOnly, onClose }) {
  const { now, showToast } = useApp();
  const [role, setRole] = useState('Employee');
  const [usePersonal, setUsePersonal] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = items.filter((t) => !t.deleted_at);
  const emailOf = (t) => (t.official_email || '').trim().toLowerCase() || (usePersonal ? (t.personal_email || '').trim().toLowerCase() : '');
  const counts = {};
  list.forEach((t) => { const e = emailOf(t); if (e) counts[e] = (counts[e] || 0) + 1; });
  const noEmail = list.filter((t) => !emailOf(t));
  const dup = list.filter((t) => emailOf(t) && counts[emailOf(t)] > 1);
  const ready = list.filter((t) => emailOf(t) && counts[emailOf(t)] === 1);

  const download = async () => {
    if (!ready.length) { showToast('Nobody to export. Every person needs a unique work email.', 'error'); return; }
    if (ready.length > 5000) { showToast('The LMS takes at most 5,000 rows per upload. Narrow the filters.', 'error'); return; }
    if (!role.trim()) { showToast('Enter the LMS role, e.g. Employee.', 'error'); return; }
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const data = wb.addWorksheet('Data');
      data.addRow(HEADERS);
      ready.forEach((t) => {
        const [first, last] = splitName(t.name);
        data.addRow([t.employee_code || '', emailOf(t), first, last, t.phone || '', t.department || '', t.designation || '', role.trim(), '', '']);   // Joining Date left blank (optional in the LMS)
      });
      data.getRow(1).font = { bold: true };
      data.columns.forEach((c, i) => { c.width = [14, 32, 16, 20, 16, 22, 24, 12, 20, 13][i]; c.numFmt = '@'; });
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
      const left = list.length - ready.length;
      showToast(`${ready.length} exported for the LMS${left ? ` · ${left} left out (no or duplicate email)` : ''}.`);
      onClose();
    } catch (e) { showToast(e.message, 'error'); }
    setBusy(false);
  };

  return (
    <Modal title="Export to LMS" onClose={onClose}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={download} disabled={busy || !ready.length}>{busy ? <Spinner size={16} /> : <Download size={16} />}Download ({ready.length})</button></>}>
      <p className="text-sm text-slate-600">
        {selectedOnly ? <>The <b>{list.length} selected</b> trainees</> : <>The <b>{list.length} trainees shown</b> with your current filters</>} go into the LMS user-import file (Data + Instructions sheets).
        Tip: tick trainees first to export only them.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="lx-role">LMS role</label>
          <input id="lx-role" className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Employee" />
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-600">
          <input type="checkbox" className="h-4 w-4 accent-ink-800" checked={usePersonal} onChange={(e) => setUsePersonal(e.target.checked)} />
          Use personal email when there is no official email
        </label>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-emerald-50 px-2 py-2"><div className="text-lg font-bold text-emerald-700">{ready.length}</div><div className="text-xs text-emerald-800">Ready</div></div>
        <div className="rounded-xl bg-amber-50 px-2 py-2"><div className="text-lg font-bold text-amber-700">{noEmail.length}</div><div className="text-xs text-amber-800">No work email</div></div>
        <div className="rounded-xl bg-red-50 px-2 py-2"><div className="text-lg font-bold text-red-700">{dup.length}</div><div className="text-xs text-red-800">Duplicate email</div></div>
      </div>
      {(noEmail.length > 0 || dup.length > 0) && (
        <div className="mt-3 max-h-32 overflow-y-auto rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-600">
          <div className="mb-1 font-semibold">Left out (the LMS would reject them):</div>
          {[...noEmail.map((t) => `${t.name} · no work email`), ...dup.map((t) => `${t.name} · ${emailOf(t)} used twice`)].map((x) => <div key={x}>{x}</div>)}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">First Name = first word of the name, Last Name = the rest. Joining Date and Manages Departments are left blank. Nothing in the app is changed.</p>
    </Modal>
  );
}
