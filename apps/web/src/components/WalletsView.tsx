'use client';

import React, { useMemo } from 'react';
import {
  PiggyBank,
  CreditCard,
  Wallet,
  Eye,
  EyeOff,
  ChevronDown,
  Plus,
  Settings,
} from 'lucide-react';
import type { Account } from '@homemoney/shared';

interface WalletsViewProps {
  accounts: Account[];
  showWalletKPIs: boolean;
  onToggleWalletKPIs: () => void;
  onCreateWallet: () => void;
  onEditWallet: (account: Account) => void;
  onViewTransactions: (accountId: string) => void;
  formatBRL: (val: number) => string;
}

export function WalletsView({
  accounts,
  showWalletKPIs,
  onToggleWalletKPIs,
  onCreateWallet,
  onEditWallet,
  onViewTransactions,
  formatBRL,
}: WalletsViewProps) {
  // Calcula todos os KPIs das carteiras em uma única passagem (memoizado)
  const walletMetrics = useMemo(() => {
    let totalCents = 0;
    let checkingCents = 0;
    let checkingCount = 0;
    let savingsCents = 0;
    let savingsCount = 0;
    let otherCents = 0;

    for (const acc of accounts) {
      const cents = Math.round((acc.currentBalance || 0) * 100);
      totalCents += cents;
      if (acc.type === 'CHECKING') {
        checkingCents += cents;
        checkingCount++;
      } else if (acc.type === 'SAVINGS') {
        savingsCents += cents;
        savingsCount++;
      } else if (acc.type === 'WALLET' || acc.type === 'INVESTMENT') {
        otherCents += cents;
      }
    }

    return {
      total: totalCents / 100,
      checking: checkingCents / 100,
      checkingCount,
      savings: savingsCents / 100,
      savingsCount,
      other: otherCents / 100,
    };
  }, [accounts]);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <PiggyBank className="w-6 h-6 text-emerald-500" />
            Gestão de Carteiras & Poupanças
          </h3>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onToggleWalletKPIs}
            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition flex items-center gap-2 cursor-pointer shadow-xs"
          >
            {showWalletKPIs ? (
              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-emerald-500" />
            )}
            <span>{showWalletKPIs ? 'Ocultar Resumo' : 'Exibir Resumo de Saldos'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                showWalletKPIs ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={onCreateWallet}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-white dark:text-slate-950 shadow-md shadow-emerald-500/20 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            Nova Carteira / Poupança
          </button>
        </div>
      </div>

      {/* Summary KPIs: Colapsável via Toggle */}
      {showWalletKPIs && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-in fade-in duration-150">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Saldo Total Consolidado
            </span>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {formatBRL(walletMetrics.total)}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {accounts.length} carteiras/poupanças cadastradas
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Contas Correntes
            </span>
            <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {formatBRL(walletMetrics.checking)}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {walletMetrics.checkingCount} contas principais
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Poupanças & Caixinhas
            </span>
            <div className="text-xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
              {formatBRL(walletMetrics.savings)}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {walletMetrics.savingsCount} caixinhas ativas
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Dinheiro & Outros
            </span>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">
              {formatBRL(walletMetrics.other)}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Carteiras físicas e investimentos
            </span>
          </div>
        </div>
      )}

      {/* Wallets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm hover:border-emerald-500/50 transition group"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center font-bold">
                  {acc.type === 'SAVINGS' ? (
                    <PiggyBank className="w-5 h-5" />
                  ) : acc.type === 'CHECKING' ? (
                    <CreditCard className="w-5 h-5" />
                  ) : (
                    <Wallet className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition">
                    {acc.name}
                  </h4>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
                    {acc.type === 'SAVINGS'
                      ? 'Poupança / Caixinha'
                      : acc.type === 'CHECKING'
                        ? 'Conta Principal'
                        : acc.type === 'INVESTMENT'
                          ? 'Investimento'
                          : 'Carteira Física'}
                  </span>
                  {acc.dueDay && acc.type === 'CHECKING' && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-medium">
                      Vence dia {acc.dueDay}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Saldo Atual:
                </span>
                <span
                  className={`text-lg font-bold ${
                    acc.currentBalance >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  {formatBRL(acc.currentBalance)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-200/50 dark:border-slate-800/50">
                <span>Saldo inicial cadastrado:</span>
                <span>{formatBRL(acc.initialBalance || 0)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onViewTransactions(acc.id)}
                className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500 hover:text-white dark:hover:text-slate-950 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 transition text-center shadow-sm cursor-pointer"
              >
                Ver Transações
              </button>
              <button
                type="button"
                onClick={() => onEditWallet(acc)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                title="Configurar Carteira"
                aria-label={`Configurar carteira ${acc.name}`}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
