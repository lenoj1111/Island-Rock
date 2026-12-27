'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPeso, formatDate } from '@/lib/format';

function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export default function PayrollClient({ defaultDates, initialRuns, activeAdvances }) {
  const [weekStart, setWeekStart] = useState(defaultDates.weekStart);
  const [weekEnd, setWeekEnd] = useState(defaultDates.weekEnd);
  const [payday, setPayday] = useState(defaultDates.payday);
  const [runs, setRuns] = useState(initialRuns);
  const [currentRun, setCurrentRun] = useState(null);
  const [savedItems, setSavedItems] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [advances, setAdvances] = useState(activeAdvances);
  const [deductions, setDeductions] = useState({}); // { cashAdvanceId: string|number }
  const [adjustments, setAdjustments] = useState({}); // { employeeId: { other_additions, other_deductions, notes } }
  const [expandedEmp, setExpandedEmp] = useState({}); // { employeeId: bool }
  const [rateInputs, setRateInputs] = useState({}); // { shiftId: { rate, saveDefault } }
  const [loading, setLoading] = useState(false);
  const [savingRateId, setSavingRateId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadPeriod = useCallback(async () => {
    if (!weekStart || !weekEnd) return;
    if (weekStart > weekEnd) {
      setError('Week Start cannot be after Week End.');
      setShifts([]);
      setSavedItems([]);
      setCurrentRun(null);
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');
    const supabase = createClient();

    const [
      { data: runData, error: runErr },
      { data: attData, error: attErr },
      { data: advData, error: advErr },
    ] = await Promise.all([
      supabase
        .from('payroll_runs')
        .select('*')
        .eq('week_start', weekStart)
        .eq('week_end', weekEnd)
        .maybeSingle(),
      supabase
        .from('attendance')
        .select(
          'id, employee_id, work_date, status, day_fraction, daily_rate_snapshot, bonus_amount, covering_for_id, notes, employees!attendance_employee_id_fkey(id, full_name, position, employment_type, default_daily_rate), covering_for:employees!attendance_covering_for_id_fkey(full_name)'
        )
        .gte('work_date', weekStart)
        .lte('work_date', weekEnd)
        .eq('status', 'present')
        .order('work_date', { ascending: true }),
      supabase.from('cash_advances').select('*').eq('status', 'active').order('date_issued', { ascending: true }),
    ]);

    const firstErr = runErr || attErr || advErr;
    if (firstErr) {
      setError(firstErr.message);
      setLoading(false);
      return;
    }

    setCurrentRun(runData || null);
    if (runData?.payday) {
      setPayday(runData.payday);
    }

    setShifts(attData || []);

    if (runData) {
      const { data: itemsData, error: itemsErr } = await supabase
        .from('payroll_items')
        .select(
          '*, employees!payroll_items_employee_id_fkey(id, full_name, position, employment_type)'
        )
        .eq('payroll_run_id', runData.id);

      if (itemsErr) {
        setError(itemsErr.message);
      } else {
        setSavedItems(itemsData || []);
        if (runData.status === 'draft' && itemsData?.length) {
          const initAdj = {};
          itemsData.forEach((it) => {
            initAdj[it.employee_id] = {
              other_additions: Number(it.other_additions || 0),
              other_deductions: Number(it.other_deductions || 0),
              notes: it.adjustment_notes || '',
            };
          });
          setAdjustments(initAdj);
        } else if (runData.status !== 'paid') {
          setAdjustments({});
        }
      }
    } else {
      setSavedItems([]);
      setAdjustments({});
    }

    if (advData) {
      setAdvances(advData);
      const initDed = {};
      advData.forEach((a) => {
        initDed[a.id] = round2(Math.min(Number(a.weekly_deduction || 0), Number(a.remaining_balance)));
      });
      setDeductions(initDed);
    }

    setLoading(false);
  }, [weekStart, weekEnd]);

  useEffect(() => {
    loadPeriod();
  }, [loadPeriod]);

  const isPaid = currentRun?.status === 'paid';

  // Group shifts by employee (used for live/draft runs and shift breakdown)
  const empMap = new Map();
  shifts.forEach((s) => {
    const emp = s.employees;
    if (!emp) return;
    if (!empMap.has(emp.id)) {
      empMap.set(emp.id, { employee: emp, shifts: [] });
    }
    empMap.get(emp.id).shifts.push(s);
  });

  // Sort alphabetically within each group
  const grouped = Array.from(empMap.values()).sort((a, b) =>
    a.employee.full_name.localeCompare(b.employee.full_name)
  );
  const regularGroups = grouped.filter((g) => g.employee.employment_type === 'regular');
  const subGroups = grouped.filter((g) => g.employee.employment_type === 'substitute');

  // If run is paid, display historical snapshot from payroll_items
  const paidRegularItems = savedItems
    .filter((it) => it.employees?.employment_type === 'regular')
    .sort((a, b) => (a.employees?.full_name || '').localeCompare(b.employees?.full_name || ''));
  const paidSubItems = savedItems
    .filter((it) => it.employees?.employment_type === 'substitute')
    .sort((a, b) => (a.employees?.full_name || '').localeCompare(b.employees?.full_name || ''));

  const missingRateShifts = shifts.filter((s) => s.daily_rate_snapshot == null);
  const hasMissingRates = !isPaid && missingRateShifts.length > 0;

  function calcEmployeeTotals(employee, empShifts) {
    const days = round2(empShifts.reduce((s, x) => s + Number(x.day_fraction || 0), 0));
    const shiftPay = round2(
      empShifts.reduce(
        (s, x) =>
          s +
          Number(x.daily_rate_snapshot || 0) * Number(x.day_fraction || 0) +
          Number(x.bonus_amount || 0),
        0
      )
    );
    const adj = adjustments[employee.id] || {};
    const otherAdd = round2(Math.max(0, Number(adj.other_additions || 0)));
    const otherDed = round2(Math.max(0, Number(adj.other_deductions || 0)));
    const empAdvs = advances.filter((a) => a.employee_id === employee.id);
    const advDed = round2(empAdvs.reduce((s, a) => s + Number(deductions[a.id] || 0), 0));
    const gross = round2(shiftPay + otherAdd);
    const totalDed = round2(advDed + otherDed);
    const net = round2(gross - totalDed);
    return { days, shiftPay, otherAdd, otherDed, advDed, empAdvs, gross, totalDed, net, notes: adj.notes || '' };
  }

  // Validation across all employees before finalizing
  const validationErrors = [];
  if (!isPaid) {
    advances.forEach((a) => {
      const empWorked = empMap.has(a.employee_id);
      if (!empWorked) return;
      const val = Number(deductions[a.id] || 0);
      if (Number.isNaN(val) || val < 0) {
        validationErrors.push(`Cash advance deduction cannot be negative.`);
      } else if (val > Number(a.remaining_balance)) {
        const empName = empMap.get(a.employee_id)?.employee?.full_name || 'Employee';
        validationErrors.push(
          `Deduction for ${empName} (${formatPeso(val)}) exceeds remaining balance (${formatPeso(
            a.remaining_balance
          )}).`
        );
      }
    });
    grouped.forEach((g) => {
      const t = calcEmployeeTotals(g.employee, g.shifts);
      if (t.net < 0) {
        validationErrors.push(
          `Net pay for ${g.employee.full_name} is negative (${formatPeso(t.net)}). Lower deductions first.`
        );
      }
    });
  }

  // Overall summary totals
  const summary = isPaid
    ? {
        count: savedItems.length,
        days: round2(savedItems.reduce((s, it) => s + Number(it.days_worked || 0), 0)),
        gross: round2(savedItems.reduce((s, it) => s + Number(it.gross_pay || 0), 0)),
        deductions: round2(savedItems.reduce((s, it) => s + Number(it.total_deductions || 0), 0)),
        net: round2(savedItems.reduce((s, it) => s + Number(it.net_pay || 0), 0)),
      }
    : grouped.reduce(
        (acc, g) => {
          const t = calcEmployeeTotals(g.employee, g.shifts);
          return {
            count: acc.count + 1,
            days: round2(acc.days + t.days),
            gross: round2(acc.gross + t.gross),
            deductions: round2(acc.deductions + t.totalDed),
            net: round2(acc.net + t.net),
          };
        },
        { count: 0, days: 0, gross: 0, deductions: 0, net: 0 }
      );

  async function saveShiftRate(shift) {
    const entry = rateInputs[shift.id];
    const rateVal = Number(entry?.rate);
    if (!rateVal || rateVal <= 0) {
      setError('Please enter a valid daily rate greater than 0.');
      return;
    }

    setSavingRateId(shift.id);
    setError('');
    const supabase = createClient();

    if (entry?.saveDefault) {
      // Save as default rate on employee and backfill all NULL-rate present shifts in this period
      const { error: empErr } = await supabase
        .from('employees')
        .update({ default_daily_rate: rateVal })
        .eq('id', shift.employee_id);
      if (empErr) {
        setError(empErr.message);
        setSavingRateId(null);
        return;
      }

      const { error: attErr } = await supabase
        .from('attendance')
        .update({ daily_rate_snapshot: rateVal })
        .eq('employee_id', shift.employee_id)
        .gte('work_date', weekStart)
        .lte('work_date', weekEnd)
        .eq('status', 'present')
        .is('daily_rate_snapshot', null);
      if (attErr) {
        setError(attErr.message);
        setSavingRateId(null);
        return;
      }
    } else {
      const { error: attErr } = await supabase
        .from('attendance')
        .update({ daily_rate_snapshot: rateVal })
        .eq('id', shift.id);
      if (attErr) {
        setError(attErr.message);
        setSavingRateId(null);
        return;
      }
    }

    setSavingRateId(null);
    await loadPeriod();
  }

  async function handleFinalizePayroll() {
    if (hasMissingRates || validationErrors.length > 0 || grouped.length === 0) return;
    setLoading(true);
    setError('');
    setSuccess('');
    const supabase = createClient();

    // Ensure payroll_run exists in draft and payday is up to date
    let run = currentRun;
    if (!run) {
      const { data: newRun, error: runErr } = await supabase
        .from('payroll_runs')
        .insert({ week_start: weekStart, week_end: weekEnd, payday, status: 'draft' })
        .select()
        .single();
      if (runErr) {
        setError(runErr.message);
        setLoading(false);
        return;
      }
      run = newRun;
    } else if (run.payday !== payday) {
      const { data: updRun, error: updErr } = await supabase
        .from('payroll_runs')
        .update({ payday })
        .eq('id', run.id)
        .select()
        .single();
      if (updErr) {
        setError(updErr.message);
        setLoading(false);
        return;
      }
      run = updRun;
    }

    // Upsert payroll_items and collect cash advance repayments
    const repaymentsPayload = [];
    for (const g of grouped) {
      const emp = g.employee;
      const t = calcEmployeeTotals(emp, g.shifts);

      const { data: pItem, error: itemErr } = await supabase
        .from('payroll_items')
        .upsert(
          {
            payroll_run_id: run.id,
            employee_id: emp.id,
            days_worked: t.days,
            gross_pay: t.gross,
            other_additions: t.otherAdd,
            other_deductions: t.otherDed,
            total_deductions: t.totalDed,
            adjustment_notes: t.notes.trim() || null,
          },
          { onConflict: 'payroll_run_id,employee_id' }
        )
        .select()
        .single();

      if (itemErr) {
        setError(itemErr.message);
        setLoading(false);
        return;
      }

      t.empAdvs.forEach((a) => {
        const amt = round2(Number(deductions[a.id] || 0));
        if (amt > 0) {
          repaymentsPayload.push({
            cash_advance_id: a.id,
            payroll_item_id: pItem.id,
            amount: amt,
          });
        }
      });
    }

    const { error: rpcErr } = await supabase.rpc('finalize_payroll', {
      p_payroll_run_id: run.id,
      p_repayments: repaymentsPayload,
    });

    if (rpcErr) {
      setError(rpcErr.message);
    } else {
      const { data: updatedRuns } = await supabase
        .from('payroll_runs')
        .select('*')
        .order('week_start', { ascending: false })
        .limit(20);
      if (updatedRuns) setRuns(updatedRuns);
      setSuccess(`Payroll finalized and marked PAID for ${formatDate(weekStart)} – ${formatDate(weekEnd)}.`);
      await loadPeriod();
    }
    setLoading(false);
  }

  function renderPaidGroup(title, list) {
    if (list.length === 0) return null;
    return (
      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">{title}</h2>
        {list.map((item) => {
          const emp = item.employees;
          const empShifts = empMap.get(item.employee_id)?.shifts || [];
          const expanded = !!expandedEmp[item.employee_id];
          return (
            <div key={item.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{emp?.full_name || 'Employee'}</div>
                  <div className="text-xs text-slate-500">
                    {emp?.position} • {Number(item.days_worked)} day(s) worked
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">
                    Gross: {formatPeso(item.gross_pay)} • Deductions: {formatPeso(item.total_deductions)}
                  </div>
                  <div className="font-bold text-emerald-700">Net Paid: {formatPeso(item.net_pay)}</div>
                </div>
              </div>
              {item.adjustment_notes && (
                <div className="text-xs text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg">
                  Note: {item.adjustment_notes}
                </div>
              )}
              {(Number(item.other_additions) > 0 || Number(item.other_deductions) > 0) && (
                <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                  {Number(item.other_additions) > 0 && (
                    <span>Other Additions: {formatPeso(item.other_additions)}</span>
                  )}
                  {Number(item.other_deductions) > 0 && (
                    <span>Other Deductions: {formatPeso(item.other_deductions)}</span>
                  )}
                </div>
              )}
              {empShifts.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedEmp((prev) => ({ ...prev, [item.employee_id]: !prev[item.employee_id] }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {expanded ? 'Hide shift breakdown' : `View ${empShifts.length} shift(s)`}
                </button>
              )}
              {expanded && empShifts.length > 0 && (
                <div className="pt-2 border-t border-slate-100 divide-y divide-slate-100 text-xs">
                  {empShifts.map((s) => {
                    const sPay =
                      Number(s.daily_rate_snapshot || 0) * Number(s.day_fraction || 0) +
                      Number(s.bonus_amount || 0);
                    return (
                      <div key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          {formatDate(s.work_date)} • {Number(s.day_fraction)} day ×{' '}
                          {formatPeso(s.daily_rate_snapshot)}
                          {Number(s.bonus_amount) > 0 ? ` + ${formatPeso(s.bonus_amount)} bonus` : ''}
                          {s.covering_for?.full_name ? ` (covering ${s.covering_for.full_name})` : ''}
                        </span>
                        <span className="font-semibold text-slate-800">{formatPeso(sPay)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  function renderDraftGroup(title, list) {
    if (list.length === 0) return null;
    return (
      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">{title}</h2>
        {list.map(({ employee, shifts: empShifts }) => {
          const t = calcEmployeeTotals(employee, empShifts);
          const expanded = !!expandedEmp[employee.id];
          const showAdj = !!adjustments[employee.id]?._open;

          return (
            <div key={employee.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{employee.full_name}</div>
                  <div className="text-xs text-slate-500">
                    {employee.position} • {t.days} day(s) worked
                    {t.totalDed > 0 ? ` • Deductions: ${formatPeso(t.totalDed)}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Gross: {formatPeso(t.gross)}</div>
                  <div
                    className={`font-bold ${
                      t.net < 0 ? 'text-rose-600' : 'text-slate-900'
                    }`}
                  >
                    Net: {formatPeso(t.net)}
                  </div>
                </div>
              </div>

              {/* Shifts missing rate */}
              {empShifts
                .filter((s) => s.daily_rate_snapshot == null)
                .map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="text-xs text-amber-900 font-medium">
                      Rate needed for {formatDate(s.work_date)} ({Number(s.day_fraction)} day)
                      {s.covering_for?.full_name ? ` • covering ${s.covering_for.full_name}` : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        placeholder="Daily rate ₱"
                        value={rateInputs[s.id]?.rate || ''}
                        onChange={(e) =>
                          setRateInputs((prev) => ({
                            ...prev,
                            [s.id]: { ...prev[s.id], rate: e.target.value },
                          }))
                        }
                        className="w-28 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                      />
                      <label className="inline-flex items-center gap-1 text-xs text-amber-900">
                        <input
                          type="checkbox"
                          checked={!!rateInputs[s.id]?.saveDefault}
                          onChange={(e) =>
                            setRateInputs((prev) => ({
                              ...prev,
                              [s.id]: { ...prev[s.id], saveDefault: e.target.checked },
                            }))
                          }
                        />
                        Save as default &amp; fill week
                      </label>
                      <button
                        type="button"
                        disabled={savingRateId === s.id}
                        onClick={() => saveShiftRate(s)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold disabled:opacity-50"
                      >
                        {savingRateId === s.id ? 'Saving...' : 'Save Rate'}
                      </button>
                    </div>
                  </div>
                ))}

              {/* Cash Advance Deductions */}
              {t.empAdvs.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  {t.empAdvs.map((adv) => {
                    const dedVal = Number(deductions[adv.id] || 0);
                    const overBal = dedVal > Number(adv.remaining_balance);
                    const afterBal = Math.max(0, round2(Number(adv.remaining_balance) - dedVal));
                    return (
                      <div key={adv.id} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600">
                            Cash Advance (Bal: <strong>{formatPeso(adv.remaining_balance)}</strong>
                            {adv.repayment_weeks ? ` • ${adv.repayment_weeks} wks` : ''}
                            {` • Weekly default: ${formatPeso(adv.weekly_deduction)}`}) → After:{' '}
                            <strong className="text-slate-800">{formatPeso(afterBal)}</strong>
                          </span>
                          <label className="flex items-center gap-2 text-slate-600">
                            Deduct this pay (₱)
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={adv.remaining_balance}
                              value={deductions[adv.id] ?? ''}
                              onChange={(e) =>
                                setDeductions((prev) => ({ ...prev, [adv.id]: e.target.value }))
                              }
                              className={`w-28 px-2.5 py-1 rounded-lg border text-right ${
                                overBal || dedVal < 0 ? 'border-rose-400 bg-rose-50' : 'border-slate-300'
                              }`}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Actions: shift breakdown + adjustments toggle */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedEmp((prev) => ({ ...prev, [employee.id]: !prev[employee.id] }))
                  }
                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:text-sky-700"
                >
                  {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {expanded ? 'Hide shifts' : `View ${empShifts.length} shift(s)`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setAdjustments((prev) => ({
                      ...prev,
                      [employee.id]: {
                        ...prev[employee.id],
                        _open: !prev[employee.id]?._open,
                      },
                    }))
                  }
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {showAdj ? 'Hide adjustments' : 'Additions / Deductions'}
                </button>
              </div>

              {expanded && (
                <div className="pt-2 border-t border-slate-100 divide-y divide-slate-100 text-xs">
                  {empShifts.map((s) => {
                    const sPay =
                      Number(s.daily_rate_snapshot || 0) * Number(s.day_fraction || 0) +
                      Number(s.bonus_amount || 0);
                    return (
                      <div key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          {formatDate(s.work_date)} • {Number(s.day_fraction)} day ×{' '}
                          {s.daily_rate_snapshot != null ? formatPeso(s.daily_rate_snapshot) : 'Rate needed'}
                          {Number(s.bonus_amount) > 0 ? ` + ${formatPeso(s.bonus_amount)} bonus` : ''}
                          {s.covering_for?.full_name ? ` (covering ${s.covering_for.full_name})` : ''}
                        </span>
                        <span className="font-semibold text-slate-800">
                          {s.daily_rate_snapshot != null ? formatPeso(sPay) : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {showAdj && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Other Additions (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={adjustments[employee.id]?.other_additions ?? ''}
                      placeholder="Allowance / bonus"
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          [employee.id]: { ...prev[employee.id], other_additions: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Other Deductions (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={adjustments[employee.id]?.other_deductions ?? ''}
                      placeholder="Breakage / uniform"
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          [employee.id]: { ...prev[employee.id], other_deductions: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Notes</label>
                    <input
                      type="text"
                      value={adjustments[employee.id]?.notes ?? ''}
                      placeholder="Reason..."
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          [employee.id]: { ...prev[employee.id], notes: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Weekly Payroll</h1>
        <p className="text-sm text-slate-500">
          Calculate weekly wages, backfill missing substitute rates, and deduct cash advances.
        </p>
      </div>

      {/* Date Pickers */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Week Start</label>
          <input
            type="date"
            value={weekStart}
            onChange={(e) => setWeekStart(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Week End</label>
          <input
            type="date"
            value={weekEnd}
            onChange={(e) => setWeekEnd(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Payday</label>
          <input
            type="date"
            disabled={isPaid}
            value={payday}
            onChange={(e) => setPayday(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
          />
        </div>
      </div>

      {/* Summary Bar */}
      {summary.count > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="text-xs text-slate-500">Employees / Days</div>
            <div className="text-lg font-bold text-slate-900 mt-0.5">
              {summary.count} <span className="text-xs font-medium text-slate-500">({summary.days} days)</span>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="text-xs text-slate-500">Total Gross Pay</div>
            <div className="text-lg font-bold text-slate-900 mt-0.5">{formatPeso(summary.gross)}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="text-xs text-slate-500">Total Deductions</div>
            <div className="text-lg font-bold text-rose-600 mt-0.5">{formatPeso(summary.deductions)}</div>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-3.5">
            <div className="text-xs text-sky-700 font-medium">Total Net Payroll</div>
            <div className="text-lg font-bold text-sky-900 mt-0.5">{formatPeso(summary.net)}</div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>
      )}

      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {hasMissingRates && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {missingRateShifts.length} present shift(s) are missing a daily rate. Fill them in below before
            marking payroll paid.
          </span>
        </div>
      )}

      {!isPaid && validationErrors.length > 0 && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm space-y-1">
          {validationErrors.map((msg, i) => (
            <div key={i}>• {msg}</div>
          ))}
        </div>
      )}

      {isPaid && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            This payroll period is marked as <strong>PAID</strong> (showing saved snapshot from payday{' '}
            {formatDate(currentRun.payday)}).
          </span>
        </div>
      )}

      {loading && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-slate-500 text-sm">
          Loading payroll period...
        </div>
      )}

      {!loading && isPaid && (
        <>
          {renderPaidGroup('Regular Staff', paidRegularItems)}
          {renderPaidGroup('Substitutes / Relievers', paidSubItems)}
        </>
      )}

      {!loading && !isPaid && (
        <>
          {renderDraftGroup('Regular Staff', regularGroups)}
          {renderDraftGroup('Substitutes / Relievers', subGroups)}
        </>
      )}

      {!loading && summary.count === 0 && !error && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
          No present attendance shifts found for {weekStart} to {weekEnd}.
        </div>
      )}

      {grouped.length > 0 && !isPaid && !loading && (
        <div className="flex justify-end">
          <button
            onClick={handleFinalizePayroll}
            disabled={loading || hasMissingRates || validationErrors.length > 0}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {(hasMissingRates || validationErrors.length > 0) && <Lock className="w-4 h-4" />}
            <span>Mark Payroll Paid ({formatPeso(summary.net)})</span>
          </button>
        </div>
      )}

      {runs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-800">Past Payroll Runs</h3>
          <div className="divide-y divide-slate-100 text-sm">
            {runs.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setWeekStart(r.week_start);
                  setWeekEnd(r.week_end);
                  setPayday(r.payday);
                }}
                className="w-full py-2 flex items-center justify-between hover:bg-slate-50 px-2 rounded-lg transition-colors text-left"
              >
                <span>
                  {formatDate(r.week_start)} – {formatDate(r.week_end)}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                    r.status === 'paid'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {r.status}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
