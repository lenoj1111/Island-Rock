'use client';

import { useState } from 'react';
import { Plus, UserCheck, UserX, Edit2, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPeso } from '@/lib/format';

export default function EmployeesClient({ initialEmployees, isOwner }) {
  const [employees, setEmployees] = useState(initialEmployees);
  const [tab, setTab] = useState('regular');
  const [showModal, setShowModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [form, setForm] = useState({
    full_name: '',
    position: 'Refiller',
    contact_info: '',
    employment_type: 'substitute',
    default_daily_rate: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filtered = employees.filter((e) => e.employment_type === tab);
  const regularCount = employees.filter((e) => e.employment_type === 'regular' && e.status === 'active').length;
  const subCount = employees.filter((e) => e.employment_type === 'substitute' && e.status === 'active').length;

  async function refreshList() {
    const supabase = createClient();
    if (isOwner) {
      const { data } = await supabase
        .from('employees')
        .select('id, full_name, contact_info, position, employment_type, default_daily_rate, status, created_at')
        .order('employment_type', { ascending: true })
        .order('full_name', { ascending: true });
      if (data) setEmployees(data);
    } else {
      const { data } = await supabase
        .from('employee_directory')
        .select('id, full_name, position, employment_type, status')
        .order('employment_type', { ascending: true })
        .order('full_name', { ascending: true });
      if (data) setEmployees(data);
    }
  }

  function openNewModal() {
    setEditingEmp(null);
    setForm({
      full_name: '',
      position: 'Refiller',
      contact_info: '',
      employment_type: isOwner ? tab : 'substitute',
      default_daily_rate: '',
    });
    setError('');
    setShowModal(true);
  }

  function openEditModal(emp) {
    setEditingEmp(emp);
    setForm({
      full_name: emp.full_name,
      position: emp.position,
      contact_info: emp.contact_info || '',
      employment_type: emp.employment_type,
      default_daily_rate: emp.default_daily_rate ?? '',
    });
    setError('');
    setShowModal(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const supabase = createClient();

    if (editingEmp && isOwner) {
      const rateVal = form.default_daily_rate === '' ? null : Number(form.default_daily_rate);
      const { error: err } = await supabase
        .from('employees')
        .update({
          full_name: form.full_name.trim(),
          position: form.position.trim(),
          contact_info: form.contact_info.trim() || null,
          employment_type: form.employment_type,
          default_daily_rate: rateVal,
        })
        .eq('id', editingEmp.id);

      if (err) {
        setError(err.message);
        setSaving(false);
        return;
      }
    } else {
      const { data: newRows, error: rpcErr } = await supabase.rpc('register_employee', {
        p_full_name: form.full_name.trim(),
        p_position: form.position.trim(),
        p_contact_info: form.contact_info.trim() || null,
        p_employment_type: isOwner ? form.employment_type : 'substitute',
      });

      if (rpcErr) {
        setError(rpcErr.message);
        setSaving(false);
        return;
      }

      if (isOwner && form.default_daily_rate !== '' && newRows?.[0]?.id) {
        await supabase
          .from('employees')
          .update({ default_daily_rate: Number(form.default_daily_rate) })
          .eq('id', newRows[0].id);
      }
    }

    await refreshList();
    setSaving(false);
    setShowModal(false);
  }

  async function toggleStatus(emp) {
    if (!isOwner) return;
    const supabase = createClient();
    const nextStatus = emp.status === 'active' ? 'inactive' : 'active';
    await supabase.from('employees').update({ status: nextStatus }).eq('id', emp.id);
    await refreshList();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees & Substitutes</h1>
          <p className="text-sm text-slate-500">
            {isOwner
              ? 'Manage regular staff, substitutes, and daily pay rates.'
              : 'Staff directory. You can register new substitutes here.'}
          </p>
        </div>
        <button
          onClick={openNewModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Register {isOwner ? 'Employee' : 'Substitute'}</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('regular')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
            tab === 'regular' ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          Regular ({regularCount})
        </button>
        <button
          onClick={() => setTab('substitute')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
            tab === 'substitute' ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          Substitutes ({subCount})
        </button>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Position</th>
              {isOwner && <th className="px-4 py-3 font-semibold">Contact</th>}
              {isOwner && <th className="px-4 py-3 font-semibold">Default Daily Rate</th>}
              <th className="px-4 py-3 font-semibold">Status</th>
              {isOwner && <th className="px-4 py-3 font-semibold text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((emp) => (
              <tr key={emp.id} className={emp.status === 'inactive' ? 'opacity-55 bg-slate-50' : ''}>
                <td className="px-4 py-3 font-medium text-slate-900">{emp.full_name}</td>
                <td className="px-4 py-3 text-slate-600">{emp.position}</td>
                {isOwner && <td className="px-4 py-3 text-slate-500">{emp.contact_info || '—'}</td>}
                {isOwner && (
                  <td className="px-4 py-3 font-medium">
                    {emp.default_daily_rate != null ? (
                      formatPeso(emp.default_daily_rate)
                    ) : (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-800">
                        Rate needed
                      </span>
                    )}
                  </td>
                )}
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                      emp.status === 'active'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {emp.status}
                  </span>
                </td>
                {isOwner && (
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => openEditModal(emp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      onClick={() => toggleStatus(emp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      {emp.status === 'active' ? (
                        <>
                          <UserX className="w-3.5 h-3.5" />
                          Archive
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          Activate
                        </>
                      )}
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={isOwner ? 6 : 3} className="px-4 py-8 text-center text-slate-500">
                  No {tab} employees found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {filtered.map((emp) => (
          <div key={emp.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold text-slate-900">{emp.full_name}</div>
                <div className="text-xs text-slate-500">{emp.position}</div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                  emp.status === 'active'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {emp.status}
              </span>
            </div>
            {isOwner && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-sm">
                <span className="text-slate-600">
                  Rate:{' '}
                  <strong className="text-slate-900">
                    {emp.default_daily_rate != null ? formatPeso(emp.default_daily_rate) : 'Rate needed'}
                  </strong>
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => openEditModal(emp)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => toggleStatus(emp)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700"
                  >
                    {emp.status === 'active' ? 'Archive' : 'Activate'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingEmp ? 'Edit Employee' : isOwner ? 'Register Employee' : 'Register Substitute'}
              </h2>
              <button onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>
            )}

            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Position</label>
                <input
                  type="text"
                  required
                  value={form.position}
                  onChange={(e) => setForm({ ...form, position: e.target.value })}
                  placeholder="Refiller, Driver, Helper, Panday"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Contact Info</label>
                <input
                  type="text"
                  value={form.contact_info}
                  onChange={(e) => setForm({ ...form, contact_info: e.target.value })}
                  placeholder="0917-xxx-xxxx"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {isOwner && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Employment Type</label>
                    <select
                      value={form.employment_type}
                      onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="regular">Regular</option>
                      <option value="substitute">Substitute</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Default Daily Rate (₱)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.default_daily_rate}
                      onChange={(e) => setForm({ ...form, default_daily_rate: e.target.value })}
                      placeholder="Leave blank if pending"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
