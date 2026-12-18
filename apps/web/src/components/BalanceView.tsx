'use client';

import React, { useMemo } from 'react';
import type { MonthlyBalance } from '@homemoney/shared';
import { formatMonthYearLabel } from '../lib/api';

interface BalanceViewProps {
  monthlyReports: MonthlyBalance[];
  selectedMonth: string;
  formatBRL: (val: number) => string;
}

export function BalanceView({ monthlyReports, selectedMonth, formatBRL }: BalanceViewProps) {
  const balanceSummary = useMemo(() => {
    let totalIncomeCents = 0;
    let totalExpenseCents = 0;
    for (const m of monthlyReports) {
      totalIncomeCents += Math.round((m.totalIncome || 0) * 100);
      totalExpenseCents += Math.round((m.totalExpense || 0) * 100);
    }
    const lastAccumulated =
      monthlyReports.length > 0 ? monthlyReports[monthlyReports.length - 1].accumulatedBalance : 0;
    return {
      monthCount: monthlyReports.length,
      totalIncome: totalIncomeCents / 100,
      totalExpense: totalExpenseCents / 100,
      netBalance: (totalIncomeCents - totalExpenseCents) / 100,
      lastAccumulated,
    };
  }, [monthlyReports]);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 overflow-hidden shadow-sm">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Balanço Financeiro Consolidado
        </h3>
      </div>
      <div className="overflow-x-auto w-full max-w-full">
        <table className="w-full text-left text-sm min-w-[550px]">
          <thead className="bg-slate-50 dark:bg-slate-900/80 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3.5 px-4">Mês/Ano</th>
              <th className="py-3.5 px-4 text-right">Total Receitas</th>
              <th className="py-3.5 px-4 text-right">Total Despesas</th>
              <th className="py-3.5 px-4 text-right">Saldo do Mês</th>
              <th className="py-3.5 px-4 text-right">Saldo Acumulado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/60 font-mono">
            {monthlyReports.map((m) => (
              <tr
                key={m.month}
                className={`hover:bg-slate-50 dark:hover:bg-slate-800/30 transition ${
                  m.month === selectedMonth ? 'bg-emerald-500/5' : ''
                }`}
              >
                <td className="py-3.5 px-4 font-sans font-semibold text-slate-900 dark:text-white">
                  {formatMonthYearLabel(m.month)}
                </td>
                <td className="py-3.5 px-4 text-right text-emerald-600 dark:text-emerald-400">
                  {formatBRL(m.totalIncome)}
                </td>
                <td className="py-3.5 px-4 text-right text-rose-500">
                  {formatBRL(m.totalExpense)}
                </td>
                <td
                  className={`py-3.5 px-4 text-right font-bold ${
                    m.netBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                  }`}
                >
                  {formatBRL(m.netBalance)}
                </td>
                <td
                  className={`py-3.5 px-4 text-right font-bold ${
                    m.accumulatedBalance >= 0
                      ? 'text-slate-900 dark:text-slate-200'
                      : 'text-rose-500'
                  }`}
                >
                  {formatBRL(m.accumulatedBalance)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50/95 dark:bg-slate-900/95 font-mono text-xs">
            <tr>
              <td className="py-3.5 px-4 font-sans font-bold text-slate-900 dark:text-white">
                <div className="flex items-center gap-2">
                  <span className="uppercase text-[11px] font-bold text-slate-500 dark:text-slate-400 tracking-wider">
                    TOTAL HISTÓRICO
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">
                    ({balanceSummary.monthCount}{' '}
                    {balanceSummary.monthCount === 1 ? 'mês' : 'meses'})
                  </span>
                </div>
              </td>
              <td className="py-3.5 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                {formatBRL(balanceSummary.totalIncome)}
              </td>
              <td className="py-3.5 px-4 text-right font-bold text-rose-500">
                {formatBRL(balanceSummary.totalExpense)}
              </td>
              <td
                className={`py-3.5 px-4 text-right font-bold ${
                  balanceSummary.netBalance >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-500'
                }`}
              >
                {formatBRL(balanceSummary.netBalance)}
              </td>
              <td
                className={`py-3.5 px-4 text-right font-bold ${
                  balanceSummary.lastAccumulated >= 0
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-rose-500'
                }`}
              >
                {formatBRL(balanceSummary.lastAccumulated)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
