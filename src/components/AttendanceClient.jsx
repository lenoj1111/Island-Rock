'use client';

import { useState } from 'react';
import { Clock3, UserPlus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const ATTENDANCE_COLUMNS =
  'id, employee_id, work_date, status, day_fraction, morning_in, morning_out, afternoon_in, afternoon_out, covering_for_id, notes';

const PERIODS = [
  { label: 'Morning', inField: 'morning_in', outField: 'morning_out' },
  { label: 'Afternoon', inField: 'afternoon_in', outField: 'afternoon_out' },
];

function toInputTime(value) {
  return value ? value.slice(0, 5) : '';
}

function getManilaTimeNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hour = parts.find((part) => part.type === 'hour')?.value || '00';
  const minute = parts.find((part) => part.type === 'minute')?.value || '00';
  return `${hour}:${minute}`;
}

function getPunchValues(record) {
  return {
    morning_in: toInputTime(record?.morning_in),
    morning_out: toInputTime(record?.morning_out),
    afternoon_in: toInputTime(record?.afternoon_in),
    afternoon_out: toInputTime(record?.afternoon_out),
  };
}

function getErrorMessage(requestError, fallback) {
  if (typeof requestError === 'string' && requestError.trim()) return requestError;
  if (
    requestError &&
    typeof requestError === 'object' &&
    'message' in requestError &&
    typeof requestError.message === 'string' &&
    requestError.message.trim()
  ) {
    return requestError.message;
  }
  return fallback;
}

function getStatus(record) {
  if (!record) return { label: 'Not recorded', className: 'bg-slate-100 text-slate-600' };
  if (record.status === 'absent') return { label: 'Absent', className: 'bg-rose-100 text-rose-700' };
  if (record.status === 'on_leave') return { label: 'On leave', className: 'bg-amber-100 text-amber-700' };
  if (record.status === 'in_progress') {
    const hasPunch = Object.values(getPunchValues(record)).some(Boolean);
    return {
      label: hasPunch ? 'In progress - not counted yet' : 'No times entered',
      className: 'bg-amber-100 text-amber-800',
    };
  }

  const dayFraction = Number(record.day_fraction || 0);
  const hasPunch = Object.values(getPunchValues(record)).some(Boolean);
  if (dayFraction >= 1) {
    return {
      label: hasPunch ? 'Full day' : 'Full day - manual entry',
      className: 'bg-emerald-100 text-emerald-700',
    };
  }
  if (dayFraction > 0) {
    return {
      label: hasPunch ? 'Half day' : 'Half day - manual entry',
      className: 'bg-sky-100 text-sky-700',
    };
  }

  return { label: 'No completed shift', className: 'bg-slate-100 text-slate-600' };
}

export default function AttendanceClient({
  initialDate,
  initialDirectory,
  initialAttendance,
  userId,
}) {
  const [workDate, setWorkDate] = useState(initialDate);
  const [directory, setDirectory] = useState(initialDirectory);
  const [records, setRecords] = useState(initialAttendance);
  const [punchDrafts, setPunchDrafts] = useState({});
  const [subPickerFor, setSubPickerFor] = useState(null);
  const [selectedSubId, setSelectedSubId] = useState('');
  const [showNewSub, setShowNewSub] = useState(false);
  const [newSubForm, setNewSubForm] = useState({ full_name: '', position: 'Refiller', contact_info: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const formattedWorkDate = workDate
    ? new Intl.DateTimeFormat('en-PH', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(`${workDate}T00:00:00`))
    : '';

  const regulars = directory.filter((employee) => employee.employment_type === 'regular');
  const substitutes = directory.filter((employee) => employee.employment_type === 'substitute');

  const duplicateMatches = newSubForm.full_name.trim()
    ? substitutes.filter((substitute) =>
        substitute.full_name.toLowerCase().includes(newSubForm.full_name.trim().toLowerCase())
      )
    : [];

  async function loadDate(dateStr) {
    if (!dateStr) return;
    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { data, error: loadError } = await supabase
        .from('attendance')
        .select(ATTENDANCE_COLUMNS)
        .eq('work_date', dateStr);

      if (loadError) throw loadError;
      setWorkDate(dateStr);
      setRecords(data || []);
      setPunchDrafts({});
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to load attendance.'));
    } finally {
      setSaving(false);
    }
  }

  function getRecord(employeeId) {
    return records.find((record) => record.employee_id === employeeId);
  }

  function getEmployeePunches(employeeId, record) {
    return punchDrafts[employeeId] || getPunchValues(record);
  }

  async function savePunch(employee, field, value, nextPunches, record) {
    const invalidPeriod = PERIODS.find(
      (period) =>
        nextPunches[period.outField] &&
        (!nextPunches[period.inField] || nextPunches[period.outField] < nextPunches[period.inField])
    );

    if (invalidPeriod) {
      setError(
        `${invalidPeriod.label} Out must be after ${invalidPeriod.label} In. Update the times and try again.`
      );
      setPunchDrafts((prev) => ({ ...prev, [employee.id]: getPunchValues(record) }));
      return;
    }

    setSaving(true);
    setError('');
    const update = {
      [field]: value || null,
      status: Object.values(nextPunches).some(Boolean) ? 'present' : 'in_progress',
      recorded_by: userId,
    };

    if (field.endsWith('_in') && !value) {
      const period = PERIODS.find((item) => item.inField === field);
      update[period.outField] = null;
    }

    try {
      const supabase = createClient();
      const request = record
        ? supabase.from('attendance').update(update).eq('id', record.id)
        : supabase.from('attendance').upsert(
            {
              employee_id: employee.id,
              work_date: workDate,
              day_fraction: 0,
              ...update,
            },
            { onConflict: 'employee_id,work_date' }
          );
      const { data, error: saveError } = await request.select(ATTENDANCE_COLUMNS).single();

      if (saveError) throw saveError;
      setRecords((prev) => [...prev.filter((item) => item.employee_id !== employee.id), data]);
      setPunchDrafts((prev) => ({ ...prev, [employee.id]: getPunchValues(data) }));
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to save this time.'));
      setPunchDrafts((prev) => ({ ...prev, [employee.id]: getPunchValues(record) }));
    } finally {
      setSaving(false);
    }
  }

  function changePunch(employee, field, value) {
    const record = getRecord(employee.id);
    const currentPunches = getEmployeePunches(employee.id, record);
    const nextPunches = { ...currentPunches, [field]: value };

    if (field.endsWith('_in') && !value) {
      const period = PERIODS.find((item) => item.inField === field);
      nextPunches[period.outField] = '';
    }

    setPunchDrafts((prev) => ({ ...prev, [employee.id]: nextPunches }));
    void savePunch(employee, field, value, nextPunches, record);
  }

  async function markAttendance(employee, status) {
    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { data, error: saveError } = await supabase
        .from('attendance')
        .upsert(
          {
            employee_id: employee.id,
            work_date: workDate,
            status,
            day_fraction: 0,
            morning_in: null,
            morning_out: null,
            afternoon_in: null,
            afternoon_out: null,
            recorded_by: userId,
          },
          { onConflict: 'employee_id,work_date' }
        )
        .select(ATTENDANCE_COLUMNS)
        .single();

      if (saveError) throw saveError;
      setRecords((prev) => [...prev.filter((record) => record.employee_id !== employee.id), data]);
      setPunchDrafts((prev) => ({ ...prev, [employee.id]: getPunchValues(data) }));

      if (status === 'absent' || status === 'on_leave') {
        setSubPickerFor(employee);
        setSelectedSubId('');
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to save attendance.'));
    } finally {
      setSaving(false);
    }
  }

  async function assignSubstitute(event) {
    event.preventDefault();
    if (!subPickerFor || !selectedSubId) return;
    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { data, error: saveError } = await supabase
        .from('attendance')
        .upsert(
          {
            employee_id: selectedSubId,
            work_date: workDate,
            status: 'in_progress',
            day_fraction: 0,
            morning_in: null,
            morning_out: null,
            afternoon_in: null,
            afternoon_out: null,
            covering_for_id: subPickerFor.id,
            recorded_by: userId,
          },
          { onConflict: 'employee_id,work_date' }
        )
        .select(ATTENDANCE_COLUMNS)
        .single();

      if (saveError) throw saveError;
      setRecords((prev) => [...prev.filter((record) => record.employee_id !== selectedSubId), data]);
      setSubPickerFor(null);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to log the substitute.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleRegisterNewSub(event) {
    event.preventDefault();
    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { data: newRows, error: registerError } = await supabase.rpc('register_employee', {
        p_full_name: newSubForm.full_name.trim(),
        p_position: newSubForm.position.trim(),
        p_contact_info: newSubForm.contact_info.trim() || null,
        p_employment_type: 'substitute',
      });

      if (registerError) throw registerError;
      if (!newRows?.[0]) throw new Error('The substitute was not created.');

      const created = newRows[0];
      setDirectory((prev) => [...prev, created]);
      setSelectedSubId(created.id);
      setNewSubForm({ full_name: '', position: 'Refiller', contact_info: '' });
      setShowNewSub(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to register the substitute.'));
    } finally {
      setSaving(false);
    }
  }

  const coveringRecords = records.filter((record) => record.covering_for_id);

  function renderPunchGrid(employee, record) {
    const punchValues = getEmployeePunches(employee.id, record);

    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {PERIODS.map((period) => (
          <div key={period.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
              <Clock3 className="h-3.5 w-3.5 text-sky-600" />
              {period.label}
            </div>
            <div className="space-y-2">
              {[
                { label: 'In', field: period.inField },
                { label: 'Out', field: period.outField },
              ].map(({ label, field }) => (
                <div key={field} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2">
                  <label htmlFor={`${employee.id}-${field}`} className="text-xs font-medium text-slate-500">
                    {label}
                  </label>
                  <input
                    id={`${employee.id}-${field}`}
                    type="time"
                    step="60"
                    value={punchValues[field]}
                    disabled={saving || (field.endsWith('_out') && !punchValues[period.inField])}
                    onChange={(event) => changePunch(employee, field, event.target.value)}
                    aria-label={`${employee.full_name} ${period.label} ${label.toLowerCase()} time`}
                    className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                  />
                  <button
                    type="button"
                    disabled={saving || (field.endsWith('_out') && !punchValues[period.inField])}
                    onClick={() => changePunch(employee, field, getManilaTimeNow())}
                    className="rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={`Set ${employee.full_name} ${period.label} ${label.toLowerCase()} to current time`}
                  >
                    Now
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Attendance</h1>
          <p className="text-sm text-slate-500">
            Log Morning and Afternoon In/Out times. Each completed shift counts as half a day.
          </p>
        </div>
        <div className="sm:text-right">
          <input
            type="date"
            value={workDate}
            onChange={(event) => loadDate(event.target.value)}
            disabled={saving}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-60"
          />
          <p aria-live="polite" className="mt-1 text-sm font-medium text-slate-600">
            {formattedWorkDate}
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {regulars.map((employee) => {
          const record = getRecord(employee.id);
          const status = getStatus(record);

          return (
            <section key={employee.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-900">{employee.full_name}</h2>
                  <p className="text-xs text-slate-500">{employee.position}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>
                  {status.label}
                </span>
              </div>

              {renderPunchGrid(employee, record)}

              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => markAttendance(employee, 'absent')}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    record?.status === 'absent'
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                  }`}
                >
                  Absent
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => markAttendance(employee, 'on_leave')}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    record?.status === 'on_leave'
                      ? 'border-amber-500 bg-amber-500 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                  }`}
                >
                  On Leave
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {regulars.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No active regular employees found.
        </div>
      )}

      {coveringRecords.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-800">Substitutes Logged for {formattedWorkDate}</h2>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {coveringRecords.map((record) => {
              const substitute = directory.find((employee) => employee.id === record.employee_id);
              const absentEmployee = directory.find((employee) => employee.id === record.covering_for_id);
              const employee =
                substitute || { id: record.employee_id, full_name: 'Inactive substitute', position: 'Substitute' };
              const status = getStatus(record);
              return (
                <section key={record.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-900">{employee.full_name}</h3>
                      <p className="text-xs text-slate-500">
                        Covering for {absentEmployee?.full_name || 'an absent employee'}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>
                      {status.label}
                    </span>
                  </div>
                  {renderPunchGrid(employee, record)}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {subPickerFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Did someone substitute?</h2>
              <button
                type="button"
                onClick={() => setSubPickerFor(null)}
                className="rounded-lg p-1 hover:bg-slate-100"
                aria-label="Close substitute dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Select a reliever covering for <strong>{subPickerFor.full_name}</strong>, or skip if none.
            </p>

            {!showNewSub ? (
              <form onSubmit={assignSubstitute} className="space-y-3">
                <select
                  value={selectedSubId}
                  onChange={(event) => setSelectedSubId(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">Select saved substitute...</option>
                  {substitutes.map((substitute) => (
                    <option key={substitute.id} value={substitute.id}>
                      {substitute.full_name} ({substitute.position})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowNewSub(true)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-600 hover:text-sky-700"
                >
                  <UserPlus className="h-4 w-4" />
                  + Register New Substitute
                </button>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubPickerFor(null)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium"
                  >
                    No Substitute
                  </button>
                  <button
                    type="submit"
                    disabled={!selectedSubId || saving}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Log Substitute
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterNewSub} className="space-y-3">
                <div>
                  <label htmlFor="sub-full-name" className="mb-1 block text-sm font-medium text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="sub-full-name"
                    type="text"
                    required
                    value={newSubForm.full_name}
                    onChange={(event) =>
                      setNewSubForm({ ...newSubForm, full_name: event.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  {duplicateMatches.length > 0 && (
                    <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                      Similar existing substitute:{' '}
                      {duplicateMatches.map((match) => (
                        <button
                          key={match.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubId(match.id);
                            setShowNewSub(false);
                          }}
                          className="mr-2 font-semibold underline"
                        >
                          Use {match.full_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="sub-position" className="mb-1 block text-sm font-medium text-slate-700">
                    Position
                  </label>
                  <input
                    id="sub-position"
                    type="text"
                    required
                    value={newSubForm.position}
                    onChange={(event) => setNewSubForm({ ...newSubForm, position: event.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sub-contact" className="mb-1 block text-sm font-medium text-slate-700">
                    Contact Info
                  </label>
                  <input
                    id="sub-contact"
                    type="text"
                    value={newSubForm.contact_info}
                    onChange={(event) => setNewSubForm({ ...newSubForm, contact_info: event.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewSub(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Register & Select
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {saving && (
        <p className="sr-only" aria-live="polite">
          Saving attendance...
        </p>
      )}
    </div>
  );
}
