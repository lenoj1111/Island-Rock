'use client';

import { useState } from 'react';
import { Check, Plus, RotateCcw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDate } from '@/lib/format';

export default function GallonsClient({
  initialBalances,
  initialTransactions,
  customers,
  userId,
  today,
}) {
  const [balances, setBalances] = useState(initialBalances);
  const [transactions, setTransactions] = useState(initialTransactions);
  const [customerList, setCustomerList] = useState(customers);

  // Inline quick borrow (huwam) form
  const [customerName, setCustomerName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [containerType, setContainerType] = useState('slim');
  const [notes, setNotes] = useState('');

  // Optional partial return count per balance row
  const [returnQtyMap, setReturnQtyMap] = useState({});
  const [busyKey, setBusyKey] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const trimmedName = customerName.trim();
  const matchedCustomer = trimmedName
    ? customerList.find((c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase())
    : null;

  const activeBorrows = balances.filter((b) => b.outstanding_balance > 0);
  const totalOut = activeBorrows.reduce((sum, b) => sum + Number(b.outstanding_balance || 0), 0);

  async function refreshLedger(supabase) {
    const [{ data: newBal, error: balErr }, { data: newTx, error: loadTxErr }] = await Promise.all([
      supabase.from('customer_gallon_balances').select('*').order('customer_name'),
      supabase
        .from('gallon_transactions')
        .select('*, customers(name)')
        .order('tx_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    if (balErr || loadTxErr) {
      throw new Error((balErr || loadTxErr).message);
    }

    if (newBal) setBalances(newBal);
    if (newTx) setTransactions(newTx);
  }

  async function handleBorrow(e) {
    e.preventDefault();
    const qty = Number(quantity);
    if (!trimmedName) {
      setError('Please enter a customer name.');
      return;
    }
    if (!qty || qty < 1) {
      setError('Quantity must be at least 1.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const supabase = createClient();
      let customerId = matchedCustomer?.id || null;

      if (!customerId) {
        const { data: newCust, error: custErr } = await supabase
          .from('customers')
          .insert({ name: trimmedName })
          .select('id, name')
          .single();

        if (custErr) throw new Error(custErr.message);

        customerId = newCust.id;
        setCustomerList((prev) =>
          [...prev, newCust].sort((a, b) => a.name.localeCompare(b.name))
        );
      }

      const { error: txErr } = await supabase.from('gallon_transactions').insert({
        customer_id: customerId,
        tx_date: today,
        container_type: containerType,
        tx_type: 'released',
        quantity: qty,
        notes: notes.trim() || 'Huwam / Borrowed',
        recorded_by: userId,
      });

      if (txErr) throw new Error(txErr.message);

      await refreshLedger(supabase);
      setCustomerName('');
      setQuantity(1);
      setNotes('');
      setSuccess(`Recorded ${qty} ${containerType.toUpperCase()} borrowed by ${trimmedName}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleReturn(balanceRow, txType = 'returned', qtyOverride = null) {
    const key = `${balanceRow.customer_id}-${balanceRow.container_type}`;
    const maxQty = Number(balanceRow.outstanding_balance);
    const qty = qtyOverride != null ? Number(qtyOverride) : maxQty;

    if (!qty || qty < 1) {
      setError('Please enter a valid quantity (at least 1).');
      return;
    }
    if (qty > maxQty) {
      setError(`Cannot exceed ${maxQty} borrowed gallon(s).`);
      return;
    }

    setBusyKey(key);
    setError('');
    setSuccess('');

    try {
      const supabase = createClient();
      const { error: txErr } = await supabase.from('gallon_transactions').insert({
        customer_id: balanceRow.customer_id,
        tx_date: today,
        container_type: balanceRow.container_type,
        tx_type: txType,
        quantity: qty,
        notes: txType === 'damaged' ? 'Marked damaged' : 'Returned',
        recorded_by: userId,
      });

      if (txErr) throw new Error(txErr.message);

      await refreshLedger(supabase);
      setReturnQtyMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setSuccess(
        txType === 'damaged'
          ? `Marked ${qty} ${balanceRow.container_type.toUpperCase()} from ${balanceRow.customer_name} as damaged.`
          : `Returned ${qty} ${balanceRow.container_type.toUpperCase()} from ${balanceRow.customer_name}!`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Borrowed Gallons (Huwam)</h1>
          <p className="text-sm text-slate-500">
            Enter a customer name and how many gallons they borrowed, then tap Return when brought back.
          </p>
        </div>
        <div className="px-3.5 py-2 rounded-2xl bg-sky-50 border border-sky-200 text-sm font-semibold text-sky-800">
          {totalOut} gallon{totalOut === 1 ? '' : 's'} out
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Quick Inline Borrow (Huwam) Form */}
      <form
        onSubmit={handleBorrow}
        className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
      >
        <div className="text-sm font-bold text-slate-800">Add Borrowed Gallon (Huwam)</div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer Name</label>
            <input
              type="text"
              required
              list="gallon-customer-suggestions"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g., Ate Maria / Walk-in"
              autoComplete="off"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            />
            <datalist id="gallon-customer-suggestions">
              {customerList.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">How Many</label>
            <input
              type="number"
              min="1"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Container</label>
            <select
              value={containerType}
              onChange={(e) => setContainerType(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="slim">Slim</option>
              <option value="round">Round</option>
              <option value="10L">10L</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Add Borrow'}</span>
            </button>
          </div>
        </div>

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional note (e.g., purok, contact, or color of cap)..."
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs"
        />
      </form>

      {/* Currently Borrowed List with One-Tap Return */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-800">
          Currently Borrowed ({activeBorrows.length})
        </h2>

        {activeBorrows.length === 0 ? (
          <p className="text-sm text-slate-500 py-2">
            All gallons are returned! Nobody currently has borrowed gallons.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeBorrows.map((b) => {
              const key = `${b.customer_id}-${b.container_type}`;
              const isBusy = busyKey === key;
              const outCount = Number(b.outstanding_balance);
              const partialVal = returnQtyMap[key] ?? '';

              return (
                <div
                  key={key}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-base">{b.customer_name}</div>
                      <div className="text-xs text-slate-500 uppercase">
                        {b.container_type} • {outCount} borrowed
                      </div>
                    </div>
                    <div className="text-2xl font-extrabold text-sky-700 leading-none">
                      {outCount}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReturn(b, 'returned', outCount)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{isBusy ? 'Saving...' : `Return${outCount > 1 ? ` All (${outCount})` : ''}`}</span>
                    </button>

                    {outCount > 1 && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="1"
                          max={outCount}
                          placeholder="Qty"
                          value={partialVal}
                          onChange={(e) =>
                            setReturnQtyMap((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="w-16 px-2 py-2 rounded-xl border border-slate-300 bg-white text-sm text-center"
                        />
                        <button
                          type="button"
                          disabled={isBusy || !partialVal}
                          onClick={() => handleReturn(b, 'returned', partialVal)}
                          className="px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-semibold"
                        >
                          Return
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReturn(b, 'damaged', partialVal || 1)}
                      className="px-2.5 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50"
                      title="Mark damaged"
                    >
                      Damaged
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-800">
          Recent History
        </div>
        <div className="divide-y divide-slate-100">
          {transactions.map((tx) => (
            <div key={tx.id} className="px-4 py-3 flex items-center justify-between text-sm">
              <div>
                <div className="font-medium text-slate-900">{tx.customers?.name}</div>
                <div className="text-xs text-slate-500">
                  {formatDate(tx.tx_date)} • {tx.container_type.toUpperCase()}
                  {tx.notes ? ` • ${tx.notes}` : ''}
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                  tx.tx_type === 'returned'
                    ? 'bg-emerald-100 text-emerald-700'
                    : tx.tx_type === 'damaged'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-sky-100 text-sky-700'
                }`}
              >
                {tx.tx_type === 'released' ? 'Borrowed' : tx.tx_type} ({tx.quantity})
              </span>
            </div>
          ))}
          {transactions.length === 0 && (
            <div className="px-4 py-6 text-center text-sm text-slate-500">
              No gallon movements recorded yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
