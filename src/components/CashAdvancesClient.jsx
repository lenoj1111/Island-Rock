'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPeso, formatDate } from '@/lib/format';

export default function CashAdvancesClient({ initialAdvances, employees, repayments, today }) {
  const [advances, setAdvances] = useState(initialAdvances);
  const [showAdd, setShowAdd] = useState(false);
  const [weeklyDeductionOverridden, setWeeklyDeductionOverridden] = useState(false);
  const [form, setForm] = useState({
    employee_id: '',
    date_issued: today,
    amount_borrowed: '',
    repayment_weeks: '',
    weekly_deduction: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const defaultWeeklyDeduction =
    Number(form.amount_borrowed) > 0 && Number(form.repayment_weeks) > 0
      ? (Number(form.amount_borrowed) / Number(form.repayment_weeks)).toFixed(2)
      : '';

  async function handleCreate(e) {
    e.preventDefault();
    if (!form.employee_id || !form.amount_borrowed) return;
    setSaving(true);
    const supabase = createClient();

    const borrowed = Number(form.amount_borrowed);
    const weeks = form.repayment_weeks ? Number(form.repayment_weeks) : null;
    const weekly =
      weeklyDeductionOverridden && form.weekly_deduction !== ''
        ? Number(form.weekly_deduction)
        : weeks
        ? Number((borrowed / weeks).toFixed(2))
        : 0;

    const { data } = await supabase
      .from('cash_advances')
      .insert({
        employee_id: form.employee_id,
        date_issued: form.date_issued,
        amount_borrowed: borrowed,
        repayment_weeks: weeks,
        weekly_deduction: weekly,
        remaining_balance: borrowed,
        status: 'active',
        notes: form.notes.trim() || null,
      })
      .select('*, employees(full_name)')
      .single();

    if (data) {
      setAdvances((prev) => [data, ...prev]);
      setForm({
        employee_id: '',
        date_issued: today,
        amount_borrowed: '',
        repayment_weeks: '',
        weekly_deduction: '',
        notes: '',
      });
      setWeeklyDeductionOverridden(false);
      setShowAdd(false);
    }
    setSaving(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Cash Advances</h1>
          <p className="text-sm text-slate-500">
            Track employee loans and repayment balances (loans are receivables, not business expenses).
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>New Cash Advance</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {advances.map((ca) => (
          <div key={ca.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold text-slate-900">{ca.employees?.full_name}</div>
                <div className="text-xs text-slate-500">Issued {formatDate(ca.date_issued)}</div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                  ca.status === 'active'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {ca.status}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Borrowed</div>
                <div className="font-semibold text-slate-900">{formatPeso(ca.amount_borrowed)}</div>
              </div>
              <div>
                <div className="text-slate-500">Weekly</div>
                <div className="font-semibold text-slate-900">{formatPeso(ca.weekly_deduction)}</div>
              </div>
              <div>
                <div className="text-slate-500">Remaining</div>
                <div className="font-bold text-rose-600">{formatPeso(ca.remaining_balance)}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {repayments.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-800">
            Recent Repayments
          </div>
          <div className="divide-y divide-slate-100">
            {repayments.map((rep) => (
              <div key={rep.id} className="px-4 py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-900">
                    {rep.cash_advances?.employees?.full_name || 'Employee'}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDate(rep.payment_date)} {rep.notes ? `• ${rep.notes}` : ''}
                  </div>
                </div>
                <div className="font-semibold text-emerald-700">{formatPeso(rep.amount)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">New Cash Advance</h2>
              <button onClick={() => setShowAdd(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Employee</label>
                <select
                  required
                  value={form.employee_id}
                  onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select employee...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Amount (₱)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={form.amount_borrowed}
                    onChange={(e) => setForm({ ...form, amount_borrowed: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Date Issued</label>
                  <input
                    type="date"
                    required
                    value={form.date_issued}
                    onChange={(e) => setForm({ ...form, date_issued: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Repayment Weeks (optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.repayment_weeks}
                    onChange={(e) => setForm({ ...form, repayment_weeks: e.target.value })}
                    placeholder="Open-ended if blank"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Weekly Payment (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={weeklyDeductionOverridden ? form.weekly_deduction : defaultWeeklyDeduction}
                    onChange={(e) => {
                      setWeeklyDeductionOverridden(e.target.value !== '');
                      setForm({ ...form, weekly_deduction: e.target.value });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Defaults to the advance divided by repayment weeks. You can change it.
                  </p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold"
              >
                {saving ? 'Saving...' : 'Save Cash Advance'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
