import { z } from 'zod';

// ==========================================
// Enums & Scopes
// ==========================================

export const TransactionType = {
  INCOME: 'INCOME', // Entrada (Bolsa, Salário, etc.)
  EXPENSE: 'EXPENSE', // Saída pessoal (Comida, Lazer, etc.)
  TRANSFER: 'TRANSFER', // Transferência entre carteiras próprias
  REIMBURSEMENT: 'REIMBURSEMENT', // Pagamento por/para terceiro a ser acertado
} as const;
export type TransactionType = typeof TransactionType[keyof typeof TransactionType];

export const PaymentMethod = {
  CREDIT: 'CREDIT', // Cartão de Crédito
  DEBIT: 'DEBIT', // Cartão de Débito
  PIX: 'PIX', // Pix direto
  PIX_CREDIT: 'PIX_CREDIT', // Pix no Crédito
  CASH: 'CASH', // Dinheiro vivo
  OTHER: 'OTHER',
} as const;
export type PaymentMethod = typeof PaymentMethod[keyof typeof PaymentMethod];

export const AccountType = {
  CHECKING: 'CHECKING', // Conta corrente / Carteira Principal
  SAVINGS: 'SAVINGS', // Poupança / Caixinha / Reserva
  WALLET: 'WALLET', // Carteira Dinheiro Vivo
  INVESTMENT: 'INVESTMENT', // Investimentos
  CREDIT_CARD: 'CREDIT_CARD', // Cartão
} as const;
export type AccountType = typeof AccountType[keyof typeof AccountType];

export type InstallmentScope = 'SINGLE' | 'FUTURE' | 'ALL';

// ==========================================
// Domain Models (Interfaces)
// ==========================================

export interface Account {
  id: string;
  name: string; // Ex: Carteira Principal (Lucas), Poupança Reserva, Nubank
  type: AccountType;
  color?: string | null;
  initialBalance: number;
  currentBalance: number;
  dueDay?: number | null;
  isArchived?: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string; // Ex: Comida, Lazer, Bolsa, etc.
  icon?: string | null;
  color?: string | null;
  isIncome: boolean;
  isArchived?: boolean;
  createdAt: string;
}

export interface Person {
  id: string;
  name: string; // Ex: Pai, Lê, Clara, Matheus
  netBalance: number; // Positivo = eles devem para você; Negativo = você deve para eles
  notes?: string | null;
  isArchived?: boolean;
  linkedUserId?: string | null;
  linkedUser?: {
    id: string;
    name: string;
    email: string;
  } | null;
  createdAt: string;
}

export interface PaymentMethodItem {
  id: string;
  name: string; // Ex: Cartão Nubank, Pix, Débito Inter, Dinheiro
  icon?: string | null;
  isArchived?: boolean;
  createdAt: string;
}

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: TransactionType;
  purchaseDate: string; // Data da compra (YYYY-MM-DD)
  dueDate: string; // Data de vencimento/fatura (YYYY-MM-DD)
  paid: boolean;
  paymentMethod: string;
  notes?: string | null;
  
  // Carteira / Conta de origem
  accountId: string;
  account?: Account;
  
  categoryId: string;
  category?: Category;
  
  // Terceiro / Contato relacionado
  personId?: string | null;
  person?: Person | null;

  // Parcelamento livre
  currentInstallment?: number | null;
  totalInstallments?: number | null;
  installmentGroupId?: string | null;

  // Origem Recorrente / Assinatura
  recurringId?: string | null;

  createdAt: string;
  updatedAt: string;
}

export interface RecurringTransaction {
  id: string;
  description: string;
  amount: number;
  type: TransactionType; // INCOME ou EXPENSE
  frequency: 'MONTHLY' | 'YEARLY' | 'WEEKLY';
  recurrenceDay: number; // 1 a 31
  paymentMethod: string;
  status: 'ACTIVE' | 'PAUSED' | 'CANCELED';
  notes?: string | null;
  autoGenerate: boolean;
  startDate?: string | null;
  endDate?: string | null;

  accountId: string;
  account?: Account;

  categoryId: string;
  category?: Category;

  createdAt: string;
  updatedAt: string;
}

export interface MonthlyBalance {
  month: string; // YYYY-MM
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  accumulatedBalance: number;
}

export interface CategoryExpenseSummary {
  categoryId: string;
  categoryName: string;
  color?: string | null;
  total: number;
  percentage: number;
}

export interface PersonBalanceSummary {
  personId: string;
  personName: string;
  toReceive: number;
  toPay: number;
  net: number;
}

// ==========================================
// Zod Schemas for Validation
// ==========================================

export const createAccountSchema = z.object({
  name: z.string().min(1, 'Nome da carteira/poupança é obrigatório'),
  type: z.nativeEnum(AccountType).default(AccountType.CHECKING),
  color: z.string().optional().nullable(),
  initialBalance: z.number().default(0),
  dueDay: z.preprocess(
    (val) => (val === '' || val === undefined || val === null ? null : Number(val)),
    z.number().int().min(1).max(31).nullable().optional()
  ),
  isArchived: z.boolean().optional(),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = createAccountSchema.partial();
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const createCategorySchema = z.object({
  name: z.string().min(1, 'Nome da categoria é obrigatório'),
  icon: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
  isIncome: z.boolean().default(false),
  isArchived: z.boolean().optional(),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const createPersonSchema = z.object({
  name: z.string().min(1, 'Nome do contato é obrigatório'),
  notes: z.string().optional().nullable(),
  isArchived: z.boolean().optional(),
});
export type CreatePersonInput = z.infer<typeof createPersonSchema>;

export const updatePersonSchema = createPersonSchema.partial();
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

export const createPaymentMethodSchema = z.object({
  name: z.string().min(1, 'Nome do método de pagamento é obrigatório'),
  icon: z.string().optional().nullable(),
  isArchived: z.boolean().optional(),
});
export type CreatePaymentMethodInput = z.infer<typeof createPaymentMethodSchema>;

export const updatePaymentMethodSchema = createPaymentMethodSchema.partial();
export type UpdatePaymentMethodInput = z.infer<typeof updatePaymentMethodSchema>;

export const createTransactionSchema = z.object({
  description: z.string().min(1, 'Descrição é obrigatória'),
  amount: z.number().positive('O valor deve ser maior que zero'),
  type: z.nativeEnum(TransactionType),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (YYYY-MM-DD)'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (YYYY-MM-DD)'),
  paid: z.boolean().default(false),
  paymentMethod: z.string().default('Crédito'),
  notes: z.string().optional().nullable(),
  accountId: z.string().min(1, 'Carteira/Conta de origem é obrigatória'),
  categoryId: z.string().min(1, 'Categoria é obrigatória'),
  personId: z.string().optional().nullable(),
  totalInstallments: z.number().int().min(1, 'Mínimo de 1 parcela').default(1),
});
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

export const updateTransactionSchema = createTransactionSchema.partial().extend({
  scope: z.enum(['SINGLE', 'FUTURE', 'ALL']).optional(),
});
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const createRecurringTransactionSchema = z.object({
  description: z.string().min(1, 'Descrição é obrigatória'),
  amount: z.number().positive('O valor deve ser maior que zero'),
  type: z.nativeEnum(TransactionType),
  frequency: z.enum(['MONTHLY', 'YEARLY', 'WEEKLY']).default('MONTHLY'),
  recurrenceDay: z.number().int().min(1).max(31).default(1),
  paymentMethod: z.string().default('Crédito'),
  notes: z.string().optional().nullable(),
  autoGenerate: z.boolean().default(true),
  accountId: z.string().min(1, 'Carteira/Conta é obrigatória'),
  categoryId: z.string().min(1, 'Categoria é obrigatória'),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
});
export type CreateRecurringTransactionInput = z.infer<typeof createRecurringTransactionSchema>;

export const updateRecurringTransactionSchema = createRecurringTransactionSchema.partial().extend({
  status: z.enum(['ACTIVE', 'PAUSED', 'CANCELED']).optional(),
});
export type UpdateRecurringTransactionInput = z.infer<typeof updateRecurringTransactionSchema>;

export const settleDebtSchema = z.object({
  personId: z.string().min(1, 'Pessoa é obrigatória'),
  accountId: z.string().min(1, 'Carteira de recebimento/pagamento é obrigatória'),
  amount: z.number().positive('O valor do acerto deve ser positivo'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().default('Acerto de contas'),
  direction: z.enum(['RECEIVE', 'PAY']).optional(),
  transactionIds: z.array(z.string()).optional(),
});
export type SettleDebtInput = z.infer<typeof settleDebtSchema>;

// ==========================================
// Authentication Schemas & Types
// ==========================================

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatar?: string | null;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export const loginSchema = z.object({
  identifier: z.string().min(1, 'Informe seu nome ou email'),
  password: z.string().min(1, 'Informe sua senha'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('Email inválido'),
  password: z.string().min(4, 'A senha deve ter no mínimo 4 caracteres'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const updateProfileSchema = z.object({
  name: z.string().min(1, 'Nome não pode ser vazio').optional(),
  email: z.string().email('E-mail inválido').optional(),
  avatar: z.string().nullable().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(4, 'Nova senha deve ter no mínimo 4 caracteres').optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const linkContactSchema = z.object({
  email: z.string().email('Informe um e-mail válido para vincular'),
});
export type LinkContactInput = z.infer<typeof linkContactSchema>;

export interface ContactInvite {
  id: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  receiverEmail: string;
  receiverId?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  personId?: string | null;
  personName?: string | null;
  createdAt: string;
}

// ==========================================
// Centralized Safe Date Utilities (UTC-Safe)
// ==========================================

export const MONTH_NAMES_SHORT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez'
] as const;

export const MONTH_NAMES_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
] as const;

/**
 * Safely parses a "YYYY-MM-DD" string into year, month (1-indexed), day
 * without timezone offset shifts.
 */
export function parseDateOnly(dateStr: string | null | undefined): { year: number; month: number; day: number } | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  return { year, month, day };
}

/**
 * Formats a "YYYY-MM-DD" or ISO string to Brazilian format "DD/MM/YYYY" safely without timezone shifts.
 */
export function formatDateBRL(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const parsed = parseDateOnly(dateStr);
  if (!parsed) return '';
  const { year, month, day } = parsed;
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

/**
 * Formats a "YYYY-MM-DD" or ISO string to Brazilian short format "DD/MM" safely without timezone shifts.
 */
export function formatDateBRLShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const parsed = parseDateOnly(dateStr);
  if (!parsed) return '';
  const { month, day } = parsed;
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/**
 * Returns the current month key "YYYY-MM" in local timezone.
 */
export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Returns today's date "YYYY-MM-DD" in local timezone.
 */
export function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Formats "YYYY-MM" into short label e.g. "mar/2026"
 */
export function formatMonthYearLabel(monthKey: string): string {
  if (!monthKey) return '';
  const parts = monthKey.split('-');
  if (parts.length === 2) {
    const year = parts[0];
    const monthIdx = parseInt(parts[1], 10) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${MONTH_NAMES_SHORT[monthIdx]}/${year}`;
    }
  }
  return monthKey;
}

/**
 * Gets previous or next month key safely (e.g. delta = -1 or +1).
 */
export function getAdjacentMonthKey(monthKey: string, delta: -1 | 1): string {
  const parts = (monthKey || getCurrentMonthKey()).split('-');
  let year = parseInt(parts[0], 10);
  let month = parseInt(parts[1], 10) + delta;
  if (month < 1) {
    month = 12;
    year -= 1;
  } else if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Safely adds months to a UTC Date, clamping the day to the last valid day of the target month
 * (e.g. Jan 31 + 1 month -> Feb 28/29 instead of overflowing to Mar 3).
 */
export function addMonthsSafe(baseDate: Date, monthsToAdd: number): Date {
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();

  const targetMonthIndex = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      normalizedMonth,
      clampedDay,
      baseDate.getUTCHours(),
      baseDate.getUTCMinutes(),
      baseDate.getUTCSeconds(),
      baseDate.getUTCMilliseconds()
    )
  );
}

/**
 * Returns the UTC start and end Date boundaries for a "YYYY-MM" month key.
 */
export function getMonthUtcRange(monthKey: string): { start: Date; end: Date } | null {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return null;
  const [year, month] = monthKey.split('-').map(Number);
  if (month < 1 || month > 12) return null;
  return {
    start: new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)),
  };
}

// ==========================================
// Centralized Currency Utilities (BRL)
// ==========================================

/**
 * Formats a numeric value to Brazilian Real currency string safely.
 */
export function formatBRL(value: number | null | undefined): string {
  const safeVal = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return safeVal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Parses Brazilian/US formatted currency strings safely (e.g. "R$ 1.234,56", "50,00.", "-250,00").
 */
export function parseBRLAmount(
  raw: string | number | null | undefined,
  options?: { allowNegative?: boolean }
): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return options?.allowNegative ? raw : Math.abs(raw);
  }
  if (!raw || typeof raw !== 'string') return 0;

  let str = raw.trim();
  const isNegative = Boolean(options?.allowNegative) && /^-/.test(str.replace(/^R\$\s*/i, '').trim());

  // Remove currency symbols/text on the left and trailing punctuation/dots/commas on the right
  str = str.replace(/^[^\d]+/, '').replace(/[^\d]+$/, '');
  if (!str) return 0;

  const hasComma = str.includes(',');
  const hasDot = str.includes('.');

  let parsed = 0;

  if (hasComma && hasDot) {
    const lastComma = str.lastIndexOf(',');
    const lastDot = str.lastIndexOf('.');
    if (lastComma > lastDot) {
      // Brazilian format: 1.234,56
      parsed = parseFloat(str.replace(/\./g, '').replace(',', '.'));
    } else {
      // US format: 1,234.56
      parsed = parseFloat(str.replace(/,/g, ''));
    }
  } else if (hasComma) {
    const parts = str.split(',');
    if (parts.length > 2) {
      // Multiple commas: treat as thousands separators
      parsed = parseFloat(str.replace(/,/g, ''));
    } else if (parts[1].length === 3 && parts[0].length <= 3) {
      // e.g. 1,200 (US thousand)
      parsed = parseFloat(str.replace(/,/g, ''));
    } else {
      // Brazilian decimal: 50,00 or 1250,5
      parsed = parseFloat(str.replace(',', '.'));
    }
  } else if (hasDot) {
    const parts = str.split('.');
    if (parts.length > 2) {
      // Multiple dots: Brazilian thousands (1.000.000)
      parsed = parseFloat(str.replace(/\./g, ''));
    } else if (parts[1].length === 3) {
      // Brazilian thousand without cents (1.200)
      parsed = parseFloat(str.replace(/\./g, ''));
    } else {
      // Standard decimal (50.00 or 12.5)
      parsed = parseFloat(str);
    }
  } else {
    parsed = parseFloat(str);
  }

  if (!Number.isFinite(parsed)) return 0;
  return isNegative ? -Math.abs(parsed) : Math.abs(parsed);
}
