'use client';

import { useState } from 'react';
import { Plus, Search, X, Tag } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPeso } from '@/lib/format';

export default function CustomersClient({
  initialCustomers,
  products,
  initialPrices,
  balances,
  isOwner,
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [prices, setPrices] = useState(initialPrices);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [priceModalCustomer, setPriceModalCustomer] = useState(null);
  const [form, setForm] = useState({ name: '', contact_info: '', address: '', notes: '' });
  const [customPriceForm, setCustomPriceForm] = useState({ product_id: '', custom_price: '' });
  const [saving, setSaving] = useState(false);

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.address || '').toLowerCase().includes(search.toLowerCase())
  );

  function getCustomerBalances(customerId) {
    return balances.filter((b) => b.customer_id === customerId && b.outstanding_balance > 0);
  }

  function getCustomerPrices(customerId) {
    return prices.filter((p) => p.customer_id === customerId);
  }

  async function handleAddCustomer(e) {
    e.preventDefault();
    setSaving(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('customers')
      .insert({
        name: form.name.trim(),
        contact_info: form.contact_info.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      })
      .select()
      .single();

    if (data) {
      setCustomers((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setForm({ name: '', contact_info: '', address: '', notes: '' });
      setShowAdd(false);
    }
    setSaving(false);
  }

  async function handleSaveCustomPrice(e) {
    e.preventDefault();
    if (!priceModalCustomer || !customPriceForm.product_id || !customPriceForm.custom_price) return;
    setSaving(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('customer_prices')
      .upsert(
        {
          customer_id: priceModalCustomer.id,
          product_id: customPriceForm.product_id,
          custom_price: Number(customPriceForm.custom_price),
        },
        { onConflict: 'customer_id,product_id' }
      )
      .select()
      .single();

    if (data) {
      setPrices((prev) => {
        const rest = prev.filter(
          (p) => !(p.customer_id === data.customer_id && p.product_id === data.product_id)
        );
        return [...rest, data];
      });
      setCustomPriceForm({ product_id: '', custom_price: '' });
    }
    setSaving(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
          <p className="text-sm text-slate-500">Manage suki, stores, offices, and borrowed gallon balances.</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Add Customer</span>
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer name or address..."
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((c) => {
          const bal = getCustomerBalances(c.id);
          const cPrices = getCustomerPrices(c.id);
          return (
            <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">{c.name}</h3>
                  <p className="text-xs text-slate-500">{c.contact_info || 'No contact'}</p>
                  {c.address && <p className="text-xs text-slate-500 mt-0.5">{c.address}</p>}
                </div>
                {isOwner && (
                  <button
                    onClick={() => setPriceModalCustomer(c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    Prices
                  </button>
                )}
              </div>

              {bal.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-500 mb-1">Borrowed Gallons</div>
                  <div className="flex flex-wrap gap-1.5">
                    {bal.map((b) => (
                      <span
                        key={b.container_type}
                        className="px-2 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700"
                      >
                        {b.container_type}: {b.outstanding_balance}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {cPrices.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-500 mb-1">Custom Suki Prices</div>
                  <div className="flex flex-wrap gap-1.5">
                    {cPrices.map((cp) => {
                      const prod = products.find((p) => p.id === cp.product_id);
                      return (
                        <span
                          key={cp.id}
                          className="px-2 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700"
                        >
                          {prod?.name}: {formatPeso(cp.custom_price)}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Customer Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Customer</h2>
              <button onClick={() => setShowAdd(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddCustomer} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Contact Info</label>
                <input
                  type="text"
                  value={form.contact_info}
                  onChange={(e) => setForm({ ...form, contact_info: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Prices Modal */}
      {priceModalCustomer && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Custom Prices: {priceModalCustomer.name}</h2>
              <button
                onClick={() => setPriceModalCustomer(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomPrice} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Product</label>
                <select
                  required
                  value={customPriceForm.product_id}
                  onChange={(e) => setCustomPriceForm({ ...customPriceForm, product_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Default: {formatPeso(p.default_price)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Custom Price (₱)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={customPriceForm.custom_price}
                  onChange={(e) => setCustomPriceForm({ ...customPriceForm, custom_price: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold"
              >
                {saving ? 'Saving...' : 'Save Custom Price'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
