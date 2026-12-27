'use client';

import { useState } from 'react';
import { Plus, Trash2, X, Banknote } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPeso, formatDate } from '@/lib/format';

export default function OrdersClient({
  initialOrders,
  customers,
  products,
  customerPrices,
  userId,
  today,
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [showNew, setShowNew] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [orderDate, setOrderDate] = useState(today);
  const [isDelivery, setIsDelivery] = useState(false);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paymentStatus, setPaymentStatus] = useState('paid');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountPaid, setAmountPaid] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([]);
  const [saving, setSaving] = useState(false);

  // Payment settlement modal for unpaid/partial orders
  const [settleOrder, setSettleOrder] = useState(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState('cash');

  function getStandardPrice(productId, custId, delivery) {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return 0;
    const custom = custId
      ? customerPrices.find((cp) => cp.customer_id === custId && cp.product_id === productId)
      : null;
    if (custom) return Number(custom.custom_price);
    if (delivery && prod.delivery_price != null) return Number(prod.delivery_price);
    return Number(prod.default_price);
  }

  function addItem() {
    if (products.length === 0) return;
    const first = products[0];
    const std = getStandardPrice(first.id, customerId, isDelivery);
    setItems((prev) => [
      ...prev,
      {
        product_id: first.id,
        description: first.name,
        container_type: first.container_type,
        quantity: 1,
        standard_unit_price: std,
        unit_price: std,
        price_override_reason: '',
        is_customer_owned: false,
      },
    ]);
  }

  function updateItem(idx, patch) {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        if (patch.product_id) {
          const prod = products.find((p) => p.id === patch.product_id);
          const std = getStandardPrice(patch.product_id, customerId, isDelivery);
          next.description = prod?.name || '';
          next.container_type = prod?.container_type || 'other';
          next.standard_unit_price = std;
          next.unit_price = std;
        }
        return next;
      })
    );
  }

  function removeItem(idx) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  const regularTotal = items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.unit_price), 0);
  const finalTotal = Math.max(0, regularTotal - Number(discountAmount || 0));

  async function handleCreateOrder(e) {
    e.preventDefault();
    if (items.length === 0) return;
    setSaving(true);

    const supabase = createClient();
    const paidVal =
      paymentStatus === 'paid'
        ? finalTotal
        : paymentStatus === 'unpaid'
        ? 0
        : Number(amountPaid || 0);

    const { data: order, error } = await supabase
      .from('orders')
      .insert({
        customer_id: customerId || null,
        order_date: orderDate,
        regular_amount: regularTotal,
        discount_amount: Number(discountAmount || 0),
        payment_status: paymentStatus,
        amount_paid: paidVal,
        payment_method: paymentStatus === 'unpaid' ? 'credit' : paymentMethod,
        notes: notes.trim() || null,
        recorded_by: userId,
      })
      .select('*, customers(name)')
      .single();

    if (!error && order) {
      const orderItemsPayload = items.map((it) => ({
        order_id: order.id,
        product_id: it.product_id,
        description: it.description,
        quantity: Number(it.quantity),
        unit_price: Number(it.unit_price),
        standard_unit_price: Number(it.standard_unit_price),
        price_override_reason:
          Number(it.unit_price) !== Number(it.standard_unit_price)
            ? it.price_override_reason.trim() || 'Manual override'
            : null,
        is_customer_owned: it.is_customer_owned,
      }));

      await supabase.from('order_items').insert(orderItemsPayload);

      // Record borrowed gallon releases if customer is selected and not customer-owned
      if (customerId) {
        const gallonRows = items
          .filter((it) => !it.is_customer_owned && it.container_type !== 'other')
          .map((it) => ({
            customer_id: customerId,
            order_id: order.id,
            tx_date: orderDate,
            container_type: it.container_type,
            tx_type: 'released',
            quantity: Number(it.quantity),
            notes: `Order ${orderDate}`,
            recorded_by: userId,
          }));

        if (gallonRows.length > 0) {
          await supabase.from('gallon_transactions').insert(gallonRows);
        }
      }

      if (paidVal > 0 && paymentMethod !== 'credit') {
        await supabase.from('payments').insert({
          order_id: order.id,
          customer_id: customerId || null,
          payment_date: orderDate,
          amount: paidVal,
          payment_method: paymentMethod,
          recorded_by: userId,
        });
      }

      const { data: refreshed } = await supabase
        .from('orders')
        .select('*, customers(name), order_items(*)')
        .order('order_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50);

      if (refreshed) setOrders(refreshed);
      setItems([]);
      setDiscountAmount('0');
      setAmountPaid('');
      setNotes('');
      setShowNew(false);
    }

    setSaving(false);
  }

  async function handleSettlePayment(e) {
    e.preventDefault();
    if (!settleOrder) return;
    const addAmt = Number(settleAmount || 0);
    if (addAmt <= 0) return;
    setSaving(true);

    const supabase = createClient();
    const newPaid = Number(settleOrder.amount_paid) + addAmt;
    const newStatus = newPaid >= Number(settleOrder.final_amount) ? 'paid' : 'partial';

    await supabase.from('payments').insert({
      order_id: settleOrder.id,
      customer_id: settleOrder.customer_id,
      payment_date: today,
      amount: addAmt,
      payment_method: settleMethod,
      notes: 'Utang settlement',
      recorded_by: userId,
    });

    const { data: updated } = await supabase
      .from('orders')
      .update({
        amount_paid: newPaid,
        payment_status: newStatus,
        payment_method: settleMethod,
      })
      .eq('id', settleOrder.id)
      .select('*, customers(name), order_items(*)')
      .single();

    if (updated) {
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    }
    setSaving(false);
    setSettleOrder(null);
    setSettleAmount('');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Orders & Sales</h1>
          <p className="text-sm text-slate-500">Log refills, deliveries, custom prices, and utang payments.</p>
        </div>
        <button
          onClick={() => {
            setShowNew(true);
            if (items.length === 0) addItem();
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>New Order</span>
        </button>
      </div>

      {/* Orders List */}
      <div className="space-y-3">
        {orders.map((ord) => {
          const balance = Math.max(0, Number(ord.final_amount) - Number(ord.amount_paid));
          return (
            <div key={ord.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">
                    {ord.customers?.name || 'Walk-in Customer'}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDate(ord.order_date)} • {ord.payment_method.toUpperCase()}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-slate-900">{formatPeso(ord.final_amount)}</div>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                      ord.payment_status === 'paid'
                        ? 'bg-emerald-100 text-emerald-700'
                        : ord.payment_status === 'partial'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {ord.payment_status}
                    {balance > 0 ? ` (${formatPeso(balance)} bal)` : ''}
                  </span>
                </div>
              </div>

              {ord.order_items?.length > 0 && (
                <div className="text-xs text-slate-600 pt-1 border-t border-slate-100 flex flex-wrap gap-2">
                  {ord.order_items.map((it) => (
                    <span key={it.id} className="px-2 py-0.5 rounded-lg bg-slate-100">
                      {it.quantity}× {it.description} @ {formatPeso(it.unit_price)}
                    </span>
                  ))}
                </div>
              )}

              {balance > 0 && (
                <div className="pt-2 flex justify-end">
                  <button
                    onClick={() => {
                      setSettleOrder(ord);
                      setSettleAmount(String(balance));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    Record Payment
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {orders.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            No orders recorded yet.
          </div>
        )}
      </div>

      {/* New Order Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">New Order</h2>
              <button onClick={() => setShowNew(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Walk-in Customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Order Date</label>
                  <input
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isDelivery}
                      onChange={(e) => setIsDelivery(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Delivery Pricing
                  </label>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-800">Items</span>
                  <button
                    type="button"
                    onClick={addItem}
                    className="text-xs font-semibold text-sky-600 hover:text-sky-700"
                  >
                    + Add Item
                  </button>
                </div>

                {items.map((it, idx) => {
                  const isOverridden = Number(it.unit_price) !== Number(it.standard_unit_price);
                  return (
                    <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-12 sm:col-span-5">
                          <select
                            value={it.product_id}
                            onChange={(e) => updateItem(idx, { product_id: e.target.value })}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <input
                            type="number"
                            min="1"
                            value={it.quantity}
                            onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                            placeholder="Qty"
                          />
                        </div>
                        <div className="col-span-6 sm:col-span-4">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={it.unit_price}
                            onChange={(e) => updateItem(idx, { unit_price: e.target.value })}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                            placeholder="Unit ₱"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <label className="inline-flex items-center gap-1.5 text-slate-600">
                          <input
                            type="checkbox"
                            checked={it.is_customer_owned}
                            onChange={(e) => updateItem(idx, { is_customer_owned: e.target.checked })}
                          />
                          Customer-owned gallon (skip borrowed tracking)
                        </label>
                        {isOverridden && (
                          <input
                            type="text"
                            value={it.price_override_reason}
                            onChange={(e) => updateItem(idx, { price_override_reason: e.target.value })}
                            placeholder="Override reason..."
                            className="px-2 py-1 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Totals & Payment */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Discount (₱)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="partial">Partial</option>
                    <option value="unpaid">Unpaid (Utang)</option>
                  </select>
                </div>
                {paymentStatus !== 'unpaid' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="cash">Cash</option>
                      <option value="gcash">GCash</option>
                      <option value="bank">Bank Transfer</option>
                    </select>
                  </div>
                )}
              </div>

              {paymentStatus === 'partial' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid Now (₱)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                <div className="text-sm">
                  Total: <strong className="text-lg text-slate-900">{formatPeso(finalTotal)}</strong>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNew(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || items.length === 0}
                    className="px-5 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Order'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settle Payment Modal */}
      {settleOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Record Payment</h2>
              <button onClick={() => setSettleOrder(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSettlePayment} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Amount (₱)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Method</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="cash">Cash</option>
                  <option value="gcash">GCash</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
              >
                {saving ? 'Saving...' : 'Confirm Payment'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
