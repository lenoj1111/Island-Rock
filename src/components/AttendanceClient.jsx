'use client';

import { useState } from 'react';
import { UserPlus, Check, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function AttendanceClient({
  initialDate,
  initialDirectory,
  initialAttendance,
  userId,
}) {
  const [workDate, setWorkDate] = useState(initialDate);
  const [directory, setDirectory] = useState(initialDirectory);
  const [records, setRecords] = useState(initialAttendance);
  const [subPickerFor, setSubPickerFor] = useState(null); // employee object who is absent/on_leave
  const [selectedSubId, setSelectedSubId] = useState('');
  const [showNewSub, setShowNewSub] = useState(false);
  const [newSubForm, setNewSubForm] = useState({ full_name: '', position: 'Refiller', contact_info: '' });
  const [saving, setSaving] = useState(false);

  const formattedWorkDate = workDate
    ? new Intl.DateTimeFormat('en-PH', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(`${workDate}T00:00:00`))
    : '';

  const regulars = directory.filter((e) => e.employment_type === 'regular');
  const substitutes = directory.filter((e) => e.employment_type === 'substitute');

  const duplicateMatches = newSubForm.full_name.trim()
    ? substitutes.filter((s) =>
        s.full_name.toLowerCase().includes(newSubForm.full_name.trim().toLowerCase())
      )
    : [];

  async function loadDate(dateStr) {
    setWorkDate(dateStr);
    const supabase = createClient();
    const { data } = await supabase
      .from('attendance')
      .select('id, employee_id, work_date, status, day_fraction, covering_for_id, notes')
      .eq('work_date', dateStr);
    setRecords(data || []);
  }

  function getRecord(empId) {
    return records.find((r) => r.employee_id === empId);
  }

  async function markAttendance(emp, status, dayFraction) {
    setSaving(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('attendance')
      .upsert(
        {
          employee_id: emp.id,
          work_date: workDate,
          status,
          day_fraction: dayFraction,
          recorded_by: userId,
        },
        { onConflict: 'employee_id,work_date' }
      )
      .select('id, employee_id, work_date, status, day_fraction, covering_for_id, notes')
      .single();

    if (data) {
      setRecords((prev) => [...prev.filter((r) => r.employee_id !== emp.id), data]);
    }
    setSaving(false);

    if (status === 'absent' || status === 'on_leave') {
      setSubPickerFor(emp);
      setSelectedSubId('');
    }
  }

  async function assignSubstitute(e) {
    e.preventDefault();
    if (!subPickerFor || !selectedSubId) return;
    setSaving(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('attendance')
      .upsert(
        {
          employee_id: selectedSubId,
          work_date: workDate,
          status: 'present',
          day_fraction: 1.0,
          covering_for_id: subPickerFor.id,
          recorded_by: userId,
        },
        { onConflict: 'employee_id,work_date' }
      )
      .select('id, employee_id, work_date, status, day_fraction, covering_for_id, notes')
      .single();

    if (data) {
      setRecords((prev) => [...prev.filter((r) => r.employee_id !== selectedSubId), data]);
    }
    setSaving(false);
    setSubPickerFor(null);
  }

  async function handleRegisterNewSub(e) {
    e.preventDefault();
    setSaving(true);
    const supabase = createClient();
    const { data: newRows, error } = await supabase.rpc('register_employee', {
      p_full_name: newSubForm.full_name.trim(),
      p_position: newSubForm.position.trim(),
      p_contact_info: newSubForm.contact_info.trim() || null,
      p_employment_type: 'substitute',
    });

    if (!error && newRows?.[0]) {
      const created = newRows[0];
      setDirectory((prev) => [...prev, created]);
      setSelectedSubId(created.id);
      setNewSubForm({ full_name: '', position: 'Refiller', contact_info: '' });
      setShowNewSub(false);
    }
    setSaving(false);
  }

  const coveringRecords = records.filter((r) => r.covering_for_id);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Attendance</h1>
          <p className="text-sm text-slate-500">Tap a button to log Full Day, Half Day, Absent, or On Leave.</p>
        </div>
        <div className="sm:text-right">
          <input
            type="date"
            value={workDate}
            onChange={(e) => loadDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium"
          />
          <p aria-live="polite" className="mt-1 text-sm font-medium text-slate-600">
            {formattedWorkDate}
          </p>
        </div>
      </div>

      {/* Regular Staff Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {regulars.map((emp) => {
          const rec = getRecord(emp.id);
          const isFull = rec?.status === 'present' && Number(rec.day_fraction) >= 1;
          const isHalf = rec?.status === 'present' && Number(rec.day_fraction) > 0 && Number(rec.day_fraction) < 1;
          const isAbsent = rec?.status === 'absent';
          const isLeave = rec?.status === 'on_leave';

          return (
            <div key={emp.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{emp.full_name}</div>
                  <div className="text-xs text-slate-500">{emp.position}</div>
                </div>
                {rec && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700">
                    <Check className="w-3 h-3" />
                    Logged
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  disabled={saving}
                  onClick={() => markAttendance(emp, 'present', 1.0)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                    isFull
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Full Day
                </button>
                <button
                  disabled={saving}
                  onClick={() => markAttendance(emp, 'present', 0.5)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                    isHalf
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Half Day
                </button>
                <button
                  disabled={saving}
                  onClick={() => markAttendance(emp, 'absent', 0.0)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                    isAbsent
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Absent
                </button>
                <button
                  disabled={saving}
                  onClick={() => markAttendance(emp, 'on_leave', 0.0)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                    isLeave
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  On Leave
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Substitutes Covering Today */}
      {coveringRecords.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h2 className="text-sm font-bold text-slate-800">
            Substitutes Logged for {formattedWorkDate}
          </h2>
          <div className="space-y-1.5">
            {coveringRecords.map((rec) => {
              const sub = directory.find((d) => d.id === rec.employee_id);
              const absentEmp = directory.find((d) => d.id === rec.covering_for_id);
              return (
                <div key={rec.id} className="text-sm text-slate-700 flex items-center justify-between py-1">
                  <span>
                    <strong>{sub?.full_name}</strong> covering for <strong>{absentEmp?.full_name}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-700">
                    Present
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Substitute Picker Modal */}
      {subPickerFor && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Did someone substitute?</h2>
              <button onClick={() => setSubPickerFor(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Select a reliever covering for <strong>{subPickerFor.full_name}</strong>, or skip if none.
            </p>

            {!showNewSub ? (
              <form onSubmit={assignSubstitute} className="space-y-3">
                <select
                  value={selectedSubId}
                  onChange={(e) => setSelectedSubId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select saved substitute...</option>
                  {substitutes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.position})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowNewSub(true)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-600 hover:text-sky-700"
                >
                  <UserPlus className="w-4 h-4" />
                  + Register New Substitute
                </button>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubPickerFor(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium"
                  >
                    No Substitute
                  </button>
                  <button
                    type="submit"
                    disabled={!selectedSubId || saving}
                    className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    Log Substitute
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterNewSub} className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newSubForm.full_name}
                    onChange={(e) => setNewSubForm({ ...newSubForm, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  {duplicateMatches.length > 0 && (
                    <div className="mt-1.5 p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      Similar existing substitute:{' '}
                      {duplicateMatches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubId(m.id);
                            setShowNewSub(false);
                          }}
                          className="underline font-semibold mr-2"
                        >
                          Use {m.full_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Position</label>
                  <input
                    type="text"
                    required
                    value={newSubForm.position}
                    onChange={(e) => setNewSubForm({ ...newSubForm, position: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Contact Info</label>
                  <input
                    type="text"
                    value={newSubForm.contact_info}
                    onChange={(e) => setNewSubForm({ ...newSubForm, contact_info: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewSub(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold"
                  >
                    Register & Select
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
