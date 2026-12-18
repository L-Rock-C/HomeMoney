'use client';

import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  X,
  ArrowRight,
  ArrowDownRight,
  ArrowUpRight,
  Repeat,
  CheckCircle2,
  Calendar,
  Wallet,
  Tag,
  CreditCard,
  User,
  Layers,
  ChevronRight,
  SkipForward,
  AlertCircle,
} from 'lucide-react';
import {
  BankNotification,
  dismissNotification,
  markNotificationReconciled,
  parseBRLAmount,
} from '../lib/bankNotificationService';
import { createTransaction, formatDueDateWithDay } from '../lib/api';
import { TextInput, CurrencyInput, Checkbox, SelectDropdown } from './ui/FormControls';
import { useEscapeKey } from '../lib/useEscapeKey';

interface ReconciliationQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  queue: BankNotification[];
  accounts: any[];
  categories: any[];
  people: any[];
  paymentMethods: any[];
  onQueueUpdated: () => void;
  onSuccessTransaction: () => void;
}

export function ReconciliationQueueModal({
  isOpen,
  onClose,
  queue,
  accounts,
  categories,
  people,
  paymentMethods,
  onQueueUpdated,
  onSuccessTransaction,
}: ReconciliationQueueModalProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalInSession, setTotalInSession] = useState(queue.length);
  const [resolvedInSession, setResolvedInSession] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inicializa sessão de conciliação
  useEffect(() => {
    if (isOpen) {
      setTotalInSession(queue.length);
      setResolvedInSession(0);
      setCurrentIndex(0);
    }
  }, [isOpen]);

  // Garante que currentIndex esteja dentro dos limites da fila
  useEffect(() => {
    if (queue.length > 0 && currentIndex >= queue.length) {
      setCurrentIndex(Math.max(0, queue.length - 1));
    }
  }, [queue.length, currentIndex]);

  // Current item form states
  const currentItem: BankNotification | undefined = queue[currentIndex];

  const [type, setType] = useState<'EXPENSE' | 'INCOME' | 'REIMBURSEMENT'>('EXPENSE');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('0,00');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [personId, setPersonId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Pix');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paid, setPaid] = useState(true);
  const [totalInstallments, setTotalInstallments] = useState('1');
  const [notes, setNotes] = useState('');

  // Sincroniza formulário com o item atual da fila
  useEffect(() => {
    if (currentItem) {
      setError(null);
      setType(currentItem.type === 'INCOME' ? 'INCOME' : 'EXPENSE');
      let autoDesc = '';
      if (currentItem.type === 'INCOME') {
        if (currentItem.paymentMethod === 'Pix' || /pix|transfer[eê]ncia/i.test(currentItem.rawText)) {
          autoDesc = `Pix de ${currentItem.targetOrSource}`;
        } else {
          autoDesc = `Recebimento de ${currentItem.targetOrSource}`;
        }
      } else {
        if (currentItem.paymentMethod === 'Pix' || /pix/i.test(currentItem.rawText)) {
          autoDesc = `Pix para ${currentItem.targetOrSource}`;
        } else if (
          currentItem.paymentMethod === 'Crédito' ||
          currentItem.paymentMethod === 'Débito' ||
          /compra|cart[aã]o/i.test(currentItem.rawText)
        ) {
          autoDesc = `Compra em ${currentItem.targetOrSource}`;
        } else {
          autoDesc = `Pagamento a ${currentItem.targetOrSource}`;
        }
      }
      setDescription(autoDesc);
      setAmount(currentItem.formattedAmount);
      setPurchaseDate(currentItem.date);

      const isCredit =
        currentItem.type !== 'INCOME' &&
        (currentItem.paymentMethod === 'Crédito' || /cr[eé]dito/i.test(currentItem.rawText));
      setPaymentMethod(isCredit ? 'Crédito' : currentItem.paymentMethod || 'Pix');
      setPaid(!isCredit);

      // Tenta detectar parcelamento no texto da notificação (ex: "em 3x", "parcelado em 10x", "em 3 parcelas")
      const raw = currentItem.rawText || '';
      const parcelasMatch = raw.match(/(?:em\s+|parcelado\s+em\s+)([2-9]|[1-4]\d)\s*(?:x|vezes|parcelas?)/i);
      if (parcelasMatch) {
        setTotalInstallments(parcelasMatch[1]);
      } else {
        setTotalInstallments('1');
      }

      setNotes(
        `Lançamento automático via Notificação ${currentItem.bank} (${currentItem.date} às ${currentItem.time})`
      );

      // Tenta associar carteira correspondente ao banco
      const matchedAccount = accounts.find((a) => {
        const accLower = a.name.toLowerCase();
        const bankLower = currentItem.bank.toLowerCase();
        return (
          accLower.includes(bankLower) ||
          (bankLower === 'nubank' && (accLower.includes('nu') || accLower.includes('roxo'))) ||
          (bankLower === 'bb' && (accLower.includes('brasil') || accLower.includes('bb'))) ||
          (bankLower === 'caixa' && accLower.includes('caixa')) ||
          (bankLower === 'bradesco' && accLower.includes('bradesco')) ||
          (bankLower === 'santander' && accLower.includes('santander')) ||
          (bankLower === 'inter' && accLower.includes('inter')) ||
          (bankLower === 'itaú' && (accLower.includes('itau') || accLower.includes('itaú') || accLower.includes('iti'))) ||
          (bankLower === 'c6 bank' && (accLower.includes('c6') || accLower.includes('c6bank'))) ||
          (bankLower === 'picpay' && accLower.includes('picpay')) ||
          (bankLower === 'mercado pago' && (accLower.includes('mercado') || accLower.includes('mp'))) ||
          (bankLower === 'pagbank' && (accLower.includes('pagbank') || accLower.includes('pagseguro')))
        );
      });
      const chosenAccount = matchedAccount || accounts[0];
      setAccountId(chosenAccount ? chosenAccount.id : '');

      // Se a conta tiver dia de vencimento definido, sugere automaticamente esse dia no vencimento
      if (chosenAccount?.dueDay) {
        setDueDate(formatDueDateWithDay(currentItem.date, chosenAccount.dueDay));
      } else {
        setDueDate(currentItem.date);
      }

      // Tenta associar categoria inicial adequada
      const matchingCategory = categories.find((c) =>
        currentItem.type === 'INCOME'
          ? c.isIncome &&
          (c.name.toLowerCase().includes('pix') ||
            c.name.toLowerCase().includes('transferência') ||
            c.name.toLowerCase().includes('receita') ||
            c.name.toLowerCase().includes('outros'))
          : !c.isIncome
      ) || categories.find((c) => (currentItem.type === 'INCOME' ? c.isIncome : !c.isIncome));
      setCategoryId(matchingCategory ? matchingCategory.id : categories[0]?.id || '');

      // Tenta achar pessoa se for contato existente
      const targetLower = currentItem.targetOrSource.toLowerCase();
      const matchedPerson = people.find((p) => {
        const personLower = p.name.toLowerCase();
        return targetLower.includes(personLower) || personLower.includes(targetLower);
      });
      setPersonId(matchedPerson ? matchedPerson.id : '');
    }
  }, [currentIndex, currentItem?.id]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  // Se a fila estiver vazia ou terminada
  const isCompleted = queue.length === 0;

  const handleDismissCurrent = () => {
    if (!currentItem) return;
    dismissNotification(currentItem.id);
    setResolvedInSession((prev) => prev + 1);
    onQueueUpdated();
    if (currentIndex >= queue.length - 1) {
      setCurrentIndex(Math.max(0, queue.length - 2));
    }
  };

  const handleSaveAndAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItem) return;

    if (!description.trim()) {
      setError('Por favor, informe a descrição.');
      return;
    }
    const cleanAmount = parseBRLAmount(amount);
    if (cleanAmount <= 0) {
      setError('Informe um valor válido.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await createTransaction({
        description: description.trim(),
        amount: cleanAmount,
        type,
        purchaseDate,
        dueDate,
        categoryId: categoryId || categories[0]?.id || '',
        accountId: accountId || accounts[0]?.id || '',
        personId: personId || null,
        paymentMethod: paymentMethod || 'Pix',
        notes: notes || undefined,
        paid,
        totalInstallments: parseInt(totalInstallments, 10) || 1,
      });

      // Marca notificação como conciliada
      markNotificationReconciled(currentItem.id);
      setResolvedInSession((prev) => prev + 1);
      onQueueUpdated();
      onSuccessTransaction();

      // Ajusta o índice para apontar para o próximo item
      if (currentIndex >= queue.length - 1) {
        setCurrentIndex(Math.max(0, queue.length - 2));
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao registrar transação.');
    } finally {
      setLoading(false);
    }
  };

  const numAmount = parseBRLAmount(amount);
  const installmentsNum = Math.max(1, parseInt(String(totalInstallments), 10) || 1);
  const installmentPreview =
    installmentsNum > 1 && numAmount > 0
      ? (numAmount / installmentsNum).toFixed(2).replace('.', ',')
      : null;
  const currentSelectedAccount = accounts.find((a) => a.id === accountId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/65 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header com barra de progresso da fila */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  Fila de Conciliação Bancária
                </h2>
                {!isCompleted && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Item {currentIndex + 1} de {queue.length} pendente(s)
                  </p>
                )}
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Barra de progresso */}
          {!isCompleted && queue.length > 0 && (
            <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-500 h-1.5 transition-all duration-300"
                style={{
                  width: `${((currentIndex + 1) / queue.length) * 100}%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Fila vazia ou concluída */}
        {isCompleted ? (
          <div className="p-8 text-center flex flex-col items-center justify-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Todas as notificações foram conciliadas!
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Seu extrato bancário está 100% sincronizado com seus lançamentos. Novas notificações aparecerão automaticamente.
              </p>
            </div>
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-bold transition hover:opacity-90"
            >
              Fechar Fila
            </button>
          </div>
        ) : (
          /* Formulário de Conciliação Rápida */
          <form onSubmit={handleSaveAndAdvance} className="p-4 sm:p-6 overflow-y-auto space-y-4">
            {error && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            {/* Card com Detalhes da Notificação Capturada */}
            {currentItem && (
              <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-sm"
                  style={{ backgroundColor: currentItem.bankColor }}
                >
                  {currentItem.bank.slice(0, 2).toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {currentItem.bank}
                    </span>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {currentItem.date} às {currentItem.time}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                    "{currentItem.rawText}"
                  </p>
                </div>
              </div>
            )}

            {/* Alternador de Tipo de Registro */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tipo do Lançamento
              </label>
              <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setType('EXPENSE')}
                  className={`flex items-center justify-center gap-1 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${type === 'EXPENSE'
                      ? 'bg-white dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-slate-200 dark:border-rose-500/30 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                    }`}
                >
                  <ArrowDownRight className="w-3.5 h-3.5 text-rose-500" />
                  Despesa
                </button>
                <button
                  type="button"
                  onClick={() => setType('INCOME')}
                  className={`flex items-center justify-center gap-1 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${type === 'INCOME'
                      ? 'bg-white dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-slate-200 dark:border-emerald-500/30 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                    }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />
                  Receita
                </button>
                <button
                  type="button"
                  onClick={() => setType('REIMBURSEMENT')}
                  className={`flex items-center justify-center gap-1 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${type === 'REIMBURSEMENT'
                      ? 'bg-white dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-slate-200 dark:border-amber-500/30 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                    }`}
                >
                  <Repeat className="w-3.5 h-3.5 text-amber-500" />
                  A Reembolsar
                </button>
              </div>
            </div>

            {/* Descrição e Valor */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <TextInput
                  label="Descrição"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Almoço, Pix fulano..."
                />
              </div>
              <div>
                <CurrencyInput
                  label="Valor (R$)"
                  required
                  value={amount}
                  onChange={(val) => setAmount(val)}
                />
              </div>
            </div>

            {/* Categoria e Carteira (Origem do Dinheiro) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <SelectDropdown
                  label="Categoria"
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  leftIcon={<Tag className="w-4 h-4 text-slate-500" />}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.isIncome ? '(Receita)' : '(Despesa)'}
                    </option>
                  ))}
                </SelectDropdown>
              </div>

              <div>
                <SelectDropdown
                  label="Conta / Carteira de Origem"
                  required
                  value={accountId}
                  onChange={(e) => {
                    const newAccId = e.target.value;
                    setAccountId(newAccId);
                    const selected = accounts.find((a) => a.id === newAccId);
                    if (selected?.dueDay) {
                      setDueDate(formatDueDateWithDay(dueDate || purchaseDate, selected.dueDay));
                    }
                  }}
                  leftIcon={<Wallet className="w-4 h-4 text-slate-500" />}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type === 'SAVINGS' ? 'Poupança/Caixinha' : a.type === 'CHECKING' ? 'Principal' : 'Carteira'}{a.dueDay ? ` • Venc. dia ${a.dueDay}` : ''})
                    </option>
                  ))}
                </SelectDropdown>
              </div>
            </div>

            {/* Contato (Terceiro) & Método */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <SelectDropdown
                  label={type === 'REIMBURSEMENT' ? 'Quem vai reembolsar? *' : 'Vincular Contato (opcional)'}
                  value={personId}
                  onChange={(e) => setPersonId(e.target.value)}
                  leftIcon={<User className="w-4 h-4 text-slate-500" />}
                  required={type === 'REIMBURSEMENT'}
                >
                  <option value="">Nenhum (Despesa própria)</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </SelectDropdown>
              </div>

              <div>
                <SelectDropdown
                  label="Método de Pagamento"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  leftIcon={<CreditCard className="w-4 h-4 text-slate-500" />}
                >
                  {paymentMethods.length > 0 ? (
                    <>
                      {paymentMethods.map((pm) => (
                        <option key={pm.id} value={pm.name}>
                          {pm.name}
                        </option>
                      ))}
                      {!paymentMethods.some((pm) => pm.name === 'Transferência') && (
                        <option value="Transferência">Transferência</option>
                      )}
                    </>
                  ) : (
                    <>
                      <option value="Pix">Pix</option>
                      <option value="Crédito">Crédito</option>
                      <option value="Débito">Débito</option>
                      <option value="Transferência">Transferência</option>
                      <option value="Dinheiro">Dinheiro</option>
                    </>
                  )}
                </SelectDropdown>
              </div>
            </div>

            {/* Datas da Operação e Vencimento */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label="Data da Operação"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                leftIcon={<Calendar className="w-4 h-4 text-slate-400" />}
              />

              <TextInput
                label="Data de Vencimento"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                leftIcon={<Calendar className="w-4 h-4 text-amber-500" />}
                badge={currentSelectedAccount?.dueDay ? `Conta: dia ${currentSelectedAccount.dueDay}` : undefined}
                helperText={
                  currentSelectedAccount?.dueDay
                    ? `Preenchido com o vencimento padrão da conta (dia ${currentSelectedAccount.dueDay}). Você pode alterar livremente.`
                    : undefined
                }
              />
            </div>

            {/* Parcelamento & Status Pago */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <TextInput
                  label="Número de Parcelas"
                  type="number"
                  min="1"
                  max="99"
                  placeholder="1 (À vista) ou ex: 12"
                  value={totalInstallments}
                  onChange={(e) => setTotalInstallments(e.target.value)}
                  leftIcon={<Layers className="w-4 h-4 text-slate-500" />}
                  badge={installmentPreview ? `${installmentsNum}x de R$ ${installmentPreview}` : undefined}
                />
              </div>

              <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                <Checkbox
                  label="Transação liquidada/paga"
                  description="Abate imediatamente do saldo da carteira"
                  checked={paid}
                  onChange={(val) => setPaid(val)}
                  align="center"
                />
              </div>
            </div>

            {/* Footer com botões de ação e fluxo de fila */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleDismissCurrent}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1.5 cursor-pointer"
                title="Salva no histórico de dispensadas e vai para a próxima sem lançar"
              >
                <SkipForward className="w-4 h-4" />
                Dispensar esta
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-bold shadow-md shadow-emerald-500/25 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    'Salvando...'
                  ) : currentIndex < queue.length - 1 ? (
                    <>
                      Salvar e Próxima ({currentIndex + 2}/{queue.length}) <ChevronRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Finalizar Conciliação
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
