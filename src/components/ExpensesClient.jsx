'use client';

import { useState } from 'react';
import { Plus, X, FolderPlus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPeso, formatDate } from '@/lib/format';

export default function ExpensesClient({ initialExpenses, initialCategories, userId, today }) {
  const [expenses, setExpenses] = useState(initialExpenses);
  const [categories, setCategories] = useState(initialCategories);
  const [showAdd, setShowAdd] = useState(false);
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [form, setForm] = useState({
    expense_date: today,
    category_id: initialCategories[0]?.id || '',
    description: '',
    amount: '',
  });
  const [saving, setSaving] = useState(false);

  async function handleAddExpense(e) {
    e.preventDefault();
    if (!form.category_id || !form.amount) return;
    setSaving(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('expenses')
      .insert({
        expense_date: form.expense_date,
        category_id: form.category_id,
        description: form.description.trim(),
        amount: Number(form.amount),
        recorded_by: userId,
      })
      .select('*, expense_categories(name)')
      .single();

    if (data) {
      setExpenses((prev) => [data, ...prev]);
      setForm({ ...form, description: '', amount: '' });
      setShowAdd(false);
    }
    setSaving(false);
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('expense_categories')
      .insert({ name: newCatName.trim(), is_active: true })
      .select()
      .single();
    if (data) {
      setCategories((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setNewCatName('');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Business Expenses</h1>
          <p className="text-sm text-slate-500">Track electricity, water, filters, fuel, repairs, and permits.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowCatModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Categories</span>
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="divide-y divide-slate-100">
          {expenses.map((exp) => (
            <div key={exp.id} className="px-4 py-3 flex items-center justify-between text-sm">
              <div>
                <div className="font-semibold text-slate-900">{exp.description}</div>
                <div className="text-xs text-slate-500">
                  {formatDate(exp.expense_date)} • {exp.expense_categories?.name}
                </div>
              </div>
              <div className="font-bold text-rose-600">{formatPeso(exp.amount)}</div>
            </div>
          ))}
          {expenses.length === 0 && (
            <div className="p-8 text-center text-slate-500 text-sm">No expenses recorded yet.</div>
          )}
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Expense</h2>
              <button onClick={() => setShowAdd(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddExpense} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                <select
                  required
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {categories
                    .filter((c) => c.is_active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Amount (₱)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={form.expense_date}
                    onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold"
              >
                {saving ? 'Saving...' : 'Save Expense'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Expense Categories</h2>
              <button onClick={() => setShowCatModal(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New category..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">
                Add
              </button>
            </form>
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-sm">
              {categories.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between">
                  <span>{c.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
