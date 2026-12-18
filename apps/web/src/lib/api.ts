import {
  parseDateOnly,
  formatDateBRL,
  formatDateBRLShort,
  getCurrentMonthKey,
  getTodayDateString,
  MONTH_NAMES_SHORT,
  MONTH_NAMES_FULL,
  formatMonthYearLabel,
  getAdjacentMonthKey,
  formatBRL,
  parseBRLAmount,
  type Account,
  type Category,
  type ContactInvite,
  type InstallmentScope,
  type MonthlyBalance,
  type PaymentMethodItem,
  type Person,
  type RecurringTransaction,
  type Transaction,
  type UserProfile,
} from '@homemoney/shared';

export {
  parseDateOnly,
  formatDateBRL,
  formatDateBRLShort,
  getCurrentMonthKey,
  getTodayDateString,
  MONTH_NAMES_SHORT,
  MONTH_NAMES_FULL,
  formatMonthYearLabel,
  getAdjacentMonthKey,
  formatBRL,
  parseBRLAmount,
  type InstallmentScope,
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3333';

const OFFLINE_CACHE_PREFIXES = [
  'homemoney_offline_accounts',
  'homemoney_offline_categories',
  'homemoney_offline_people',
  'homemoney_offline_payment_methods',
];

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// ==========================================
// Authentication & Scoped Offline Storage
// ==========================================

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('homemoney_token');
}

export function setAuthToken(token: string) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('homemoney_token', token);
  }
}

export function getStoredUser(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('homemoney_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as UserProfile) : null;
  } catch {
    try {
      localStorage.removeItem('homemoney_user');
    } catch {}
    return null;
  }
}

export function setStoredUser(user: UserProfile) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('homemoney_user', JSON.stringify(user));
  }
}

function getScopedOfflineKey(baseKey: string): string | null {
  const uid = getStoredUser()?.id;
  if (!uid) return null;
  return `${baseKey}_${uid}`;
}

function getLocalFallback<T>(baseKey: string): T | null {
  if (typeof window === 'undefined') return null;
  const scopedKey = getScopedOfflineKey(baseKey);
  if (!scopedKey) return null;
  try {
    const raw = localStorage.getItem(scopedKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setLocalFallback(baseKey: string, data: unknown) {
  if (typeof window === 'undefined') return;
  const scopedKey = getScopedOfflineKey(baseKey);
  if (!scopedKey) return;
  try {
    localStorage.setItem(scopedKey, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearOfflineCaches(userId?: string) {
  if (typeof window === 'undefined') return;
  try {
    const uid = userId || getStoredUser()?.id;
    for (const prefix of OFFLINE_CACHE_PREFIXES) {
      localStorage.removeItem(prefix); // Legacy unscoped key
      if (uid) localStorage.removeItem(`${prefix}_${uid}`);
    }
    localStorage.removeItem('homemoney_app_cache_v1');
    if (uid) localStorage.removeItem(`homemoney_app_cache_v2_${uid}`);
  } catch {}
}

export function clearAuthToken() {
  if (typeof window !== 'undefined') {
    const uid = getStoredUser()?.id;
    clearOfflineCaches(uid);
    localStorage.removeItem('homemoney_token');
    localStorage.removeItem('homemoney_user');
  }
}

// ==========================================
// Centralized HTTP Client
// ==========================================

interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  fallbackError: string;
  skipAuth?: boolean;
  signal?: AbortSignal;
  expectEmpty?: boolean;
}

function extractErrorMessage(errBody: unknown, fallback: string): string {
  if (!errBody || typeof errBody !== 'object') return fallback;
  const record = errBody as Record<string, unknown>;
  if (typeof record.error === 'string' && record.error.trim()) return record.error;
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.message === 'string' && nested.message.trim()) return nested.message;
  }
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  return fallback;
}

async function apiRequest<T = unknown>(path: string, options: ApiRequestOptions): Promise<T> {
  const { method = 'GET', body, fallbackError, skipAuth = false, signal, expectEmpty = false } = options;

  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!skipAuth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
    signal,
  });

  if (res.status === 401 && !skipAuth) {
    clearAuthToken();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('homemoney:unauthorized'));
    }
    const errBody = await res.json().catch(() => ({}));
    throw new ApiError(401, extractErrorMessage(errBody, 'Sessão expirada. Faça login novamente.'));
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new ApiError(res.status, extractErrorMessage(errBody, fallbackError));
  }

  if (expectEmpty || res.status === 204) {
    return true as unknown as T;
  }

  return res.json() as Promise<T>;
}

async function apiGetWithOfflineFallback<T>(
  path: string,
  cacheKey: string,
  fallbackError: string,
  shouldCache = true
): Promise<T> {
  try {
    const data = await apiRequest<T>(path, { fallbackError });
    if (shouldCache) setLocalFallback(cacheKey, data);
    return data;
  } catch (err) {
    // Never return stale cache on auth failures or aborts
    if (err instanceof ApiError && err.status === 401) throw err;
    if ((err as Error)?.name === 'AbortError') throw err;
    if (shouldCache) {
      const fallback = getLocalFallback<T>(cacheKey);
      if (fallback) return fallback;
    }
    throw err;
  }
}

// ==========================================
// Auth Endpoints
// ==========================================

export async function loginUser(data: { identifier: string; password: string }) {
  const result = await apiRequest<{ token: string; user: UserProfile }>('/auth/login', {
    method: 'POST',
    body: data,
    skipAuth: true,
    fallbackError: 'Falha ao realizar login',
  });
  setAuthToken(result.token);
  setStoredUser(result.user);
  return result;
}

export async function registerUser(data: { name: string; email: string; password: string }) {
  const result = await apiRequest<{ token: string; user: UserProfile }>('/auth/register', {
    method: 'POST',
    body: data,
    skipAuth: true,
    fallbackError: 'Falha ao cadastrar usuário',
  });
  setAuthToken(result.token);
  setStoredUser(result.user);
  return result;
}

export async function fetchCurrentUser() {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const data = await apiRequest<{ user: UserProfile }>('/auth/me', {
      fallbackError: 'Sessão inválida',
    });
    setStoredUser(data.user);
    return data.user;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
      clearAuthToken();
      return null;
    }
    throw err;
  }
}

// ==========================================
// Reports
// ==========================================

export async function fetchMonthlyReports(signal?: AbortSignal) {
  return apiRequest<MonthlyBalance[]>('/reports/monthly', {
    fallbackError: 'Falha ao buscar relatório mensal',
    signal,
  });
}

export async function fetchCategoryReports(month?: string, signal?: AbortSignal) {
  const path = month ? `/reports/by-category?month=${encodeURIComponent(month)}` : '/reports/by-category';
  return apiRequest<{ grandTotal: number; categories: Array<{ categoryId: string; categoryName: string; color?: string | null; total: number; count: number; percentage: number }> }>(path, {
    fallbackError: 'Falha ao buscar despesas por categoria',
    signal,
  });
}

// ==========================================
// Accounts / Wallets (Carteiras & Poupanças)
// ==========================================

export async function fetchAccounts() {
  return apiGetWithOfflineFallback<Account[]>(
    '/accounts',
    'homemoney_offline_accounts',
    'Falha ao buscar contas/carteiras'
  );
}

export function formatDueDateWithDay(baseDateStr: string, dueDay: number): string {
  if (!baseDateStr || !dueDay) return baseDateStr;
  const parts = baseDateStr.split('-');
  if (parts.length < 2) return baseDateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(month)) return baseDateStr;

  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(Math.max(1, dueDay), maxDay);

  const paddedMonth = String(month).padStart(2, '0');
  const paddedDay = String(day).padStart(2, '0');
  return `${year}-${paddedMonth}-${paddedDay}`;
}

export async function createAccount(data: {
  name: string;
  type?: string;
  color?: string;
  initialBalance?: number;
  dueDay?: number | null;
}) {
  return apiRequest<Account>('/accounts', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao criar carteira/poupança',
  });
}

export async function updateAccount(id: string, data: Record<string, unknown>) {
  return apiRequest<Account>(`/accounts/${id}`, {
    method: 'PATCH',
    body: data,
    fallbackError: 'Falha ao atualizar carteira',
  });
}

export async function deleteAccount(id: string) {
  return apiRequest(`/accounts/${id}`, {
    method: 'DELETE',
    fallbackError: 'Falha ao excluir carteira',
    expectEmpty: true,
  });
}

// ==========================================
// Categories
// ==========================================

export async function fetchCategories(includeArchived = false) {
  const path = includeArchived ? '/categories?includeArchived=true' : '/categories';
  return apiGetWithOfflineFallback<Category[]>(
    path,
    'homemoney_offline_categories',
    'Falha ao buscar categorias',
    !includeArchived
  );
}

export async function createCategory(data: { name: string; icon?: string | null; color?: string | null; isIncome?: boolean }) {
  return apiRequest<Category>('/categories', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao criar categoria',
  });
}

export async function updateCategory(id: string, data: Record<string, unknown>) {
  return apiRequest<Category>(`/categories/${id}`, {
    method: 'PATCH',
    body: data,
    fallbackError: 'Falha ao atualizar categoria',
  });
}

export async function deleteCategory(id: string) {
  return apiRequest(`/categories/${id}`, {
    method: 'DELETE',
    fallbackError: 'Falha ao excluir categoria',
    expectEmpty: true,
  });
}

// ==========================================
// People / Contacts
// ==========================================

export async function fetchPeople(includeArchived = false) {
  const path = includeArchived ? '/people?includeArchived=true' : '/people';
  return apiGetWithOfflineFallback<Person[]>(
    path,
    'homemoney_offline_people',
    'Falha ao buscar contatos',
    !includeArchived
  );
}

export async function fetchPersonPendingTransactions(personId: string) {
  return apiRequest<Transaction[]>(`/people/${personId}/pending-transactions`, {
    fallbackError: 'Falha ao buscar transações pendentes do contato',
  });
}

export async function createPerson(data: { name: string; notes?: string | null }) {
  return apiRequest<Person>('/people', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao criar contato',
  });
}

export async function updatePerson(id: string, data: Record<string, unknown>) {
  return apiRequest<Person>(`/people/${id}`, {
    method: 'PATCH',
    body: data,
    fallbackError: 'Falha ao atualizar contato',
  });
}

export async function deletePerson(id: string) {
  return apiRequest(`/people/${id}`, {
    method: 'DELETE',
    fallbackError: 'Falha ao excluir contato',
    expectEmpty: true,
  });
}

// ==========================================
// Payment Methods
// ==========================================

export async function fetchPaymentMethods(includeArchived = false) {
  const path = includeArchived ? '/payment-methods?includeArchived=true' : '/payment-methods';
  return apiGetWithOfflineFallback<PaymentMethodItem[]>(
    path,
    'homemoney_offline_payment_methods',
    'Falha ao buscar métodos de pagamento',
    !includeArchived
  );
}

export async function createPaymentMethod(data: { name: string; icon?: string | null }) {
  return apiRequest<PaymentMethodItem>('/payment-methods', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao criar método de pagamento',
  });
}

export async function updatePaymentMethod(id: string, data: Record<string, unknown>) {
  return apiRequest<PaymentMethodItem>(`/payment-methods/${id}`, {
    method: 'PATCH',
    body: data,
    fallbackError: 'Falha ao atualizar método de pagamento',
  });
}

export async function deletePaymentMethod(id: string) {
  return apiRequest(`/payment-methods/${id}`, {
    method: 'DELETE',
    fallbackError: 'Falha ao excluir método de pagamento',
    expectEmpty: true,
  });
}

// ==========================================
// Transactions
// ==========================================

export async function fetchTransactions(
  params?: {
    month?: string;
    startDate?: string;
    endDate?: string;
    type?: string;
    accountId?: string;
    categoryId?: string;
    personId?: string;
    paid?: boolean;
  },
  signal?: AbortSignal
) {
  const query = new URLSearchParams();
  if (params?.month) query.set('month', params.month);
  if (params?.startDate) query.set('startDate', params.startDate);
  if (params?.endDate) query.set('endDate', params.endDate);
  if (params?.type) query.set('type', params.type);
  if (params?.accountId) query.set('accountId', params.accountId);
  if (params?.categoryId) query.set('categoryId', params.categoryId);
  if (params?.personId) query.set('personId', params.personId);
  if (params?.paid !== undefined) query.set('paid', String(params.paid));

  return apiRequest<Transaction[]>(`/transactions?${query.toString()}`, {
    fallbackError: 'Falha ao buscar transações',
    signal,
  });
}

export async function createTransaction(data: Record<string, unknown>) {
  return apiRequest<Transaction | { message: string; groupId: string; transactions: Transaction[] }>('/transactions', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao criar transação',
  });
}

export async function updateTransaction(id: string, data: Record<string, unknown>, scope?: InstallmentScope) {
  const path = scope ? `/transactions/${id}?scope=${scope}` : `/transactions/${id}`;
  return apiRequest<Transaction>(path, {
    method: 'PATCH',
    body: { ...data, scope },
    fallbackError: 'Falha ao atualizar transação',
  });
}

export async function toggleTransactionPaid(id: string) {
  return apiRequest(`/transactions/${id}/toggle-paid`, {
    method: 'PATCH',
    fallbackError: 'Falha ao alterar status da transação',
  });
}

export async function deleteTransaction(id: string, scope?: InstallmentScope) {
  const path = scope ? `/transactions/${id}?scope=${scope}` : `/transactions/${id}`;
  return apiRequest(path, {
    method: 'DELETE',
    fallbackError: 'Falha ao excluir transação',
    expectEmpty: true,
  });
}

export async function settleDebt(
  personId: string,
  data: {
    accountId: string;
    amount: number;
    date: string;
    description?: string;
    direction?: 'RECEIVE' | 'PAY';
    transactionIds?: string[];
  }
) {
  return apiRequest(`/people/${personId}/settle`, {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao liquidar acerto',
  });
}

// ==========================================
// Profile & Contact Linking
// ==========================================

export async function updateUserProfile(data: {
  name?: string;
  email?: string;
  avatar?: string | null;
  currentPassword?: string;
  newPassword?: string;
}) {
  const result = await apiRequest<{ token?: string; user?: UserProfile }>('/auth/profile', {
    method: 'PATCH',
    body: data,
    fallbackError: 'Falha ao atualizar perfil',
  });
  if (result.token) setAuthToken(result.token);
  if (result.user) setStoredUser(result.user);
  return result;
}

export async function linkPersonToUser(personId: string, email: string) {
  return apiRequest(`/people/${personId}/link`, {
    method: 'POST',
    body: { email },
    fallbackError: 'Falha ao vincular usuário',
  });
}

export async function unlinkPerson(personId: string) {
  return apiRequest(`/people/${personId}/unlink`, {
    method: 'POST',
    body: {},
    fallbackError: 'Falha ao desvincular usuário',
  });
}

export async function fetchContactInvites() {
  return apiRequest<{ received: ContactInvite[]; sent: ContactInvite[] }>('/invites', {
    fallbackError: 'Falha ao buscar convites de conexão',
  });
}

export async function acceptContactInvite(inviteId: string) {
  return apiRequest(`/invites/${inviteId}/accept`, {
    method: 'POST',
    body: {},
    fallbackError: 'Falha ao aceitar convite',
  });
}

export async function rejectContactInvite(inviteId: string) {
  return apiRequest(`/invites/${inviteId}/reject`, {
    method: 'POST',
    body: {},
    fallbackError: 'Falha ao recusar convite',
  });
}

// ==========================================
// Transfer & Reimbursement Notifications
// ==========================================

export interface TransferNotificationItem {
  id: string;
  transactionId?: string | null;
  description: string;
  amount: number;
  type: string;
  date: string;
  paymentMethod: string;
  notes?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  createdAt: string;
  sender: {
    id: string;
    name: string;
    email: string;
    avatar?: string | null;
  };
}

export async function fetchPendingTransfers(): Promise<TransferNotificationItem[]> {
  return apiRequest<TransferNotificationItem[]>('/transfers/pending', {
    fallbackError: 'Falha ao buscar transferências pendentes',
  });
}

export async function respondToTransfer(
  id: string,
  data: { action: 'ACCEPT' | 'REJECT'; accountId?: string; targetType?: 'INCOME' | 'EXPENSE' }
) {
  return apiRequest(`/transfers/${id}/respond`, {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao responder à transferência',
  });
}

export async function fetchTransferHistory() {
  return apiRequest('/transfers/history', {
    fallbackError: 'Falha ao buscar histórico de transferências',
  });
}

export async function simulateTransferNotification(data: {
  direction?: 'INCOMING' | 'OUTGOING';
  amount?: number;
  description?: string;
  otherEmail?: string;
}) {
  return apiRequest('/transfers/simulate', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao simular transferência',
  });
}

export interface BulkDeleteFilters {
  scope?: 'ALL' | 'FILTERED';
  month?: string;
  startDate?: string;
  endDate?: string;
  accountId?: string;
  categoryId?: string;
  personId?: string;
  type?: string;
  paid?: boolean | string;
}

export async function fetchBulkDeletePreview(filters: BulkDeleteFilters) {
  return apiRequest<{ count: number; totalAmount: number }>('/transactions/bulk-delete-preview', {
    method: 'POST',
    body: filters,
    fallbackError: 'Falha ao obter prévia de exclusão',
  });
}

export async function executeBulkDelete(filters: BulkDeleteFilters) {
  return apiRequest<{ deletedCount: number }>('/transactions/bulk-delete', {
    method: 'POST',
    body: filters,
    fallbackError: 'Falha ao executar exclusão em massa',
  });
}

// ==========================================
// Recurring Transactions (Assinaturas & Fixos)
// ==========================================

export interface RecurringMetrics {
  totalFixedIncomes: number;
  totalFixedExpenses: number;
  totalSubscriptions: number;
  netFreeBalance: number;
  activeCount: number;
  pausedCount: number;
  totalCount: number;
}

export interface RecurringResponse {
  items: RecurringTransaction[];
  metrics: RecurringMetrics;
}

export async function fetchRecurringTransactions(status?: string): Promise<RecurringResponse> {
  const query = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<RecurringResponse>(`/recurring${query}`, {
    fallbackError: 'Falha ao carregar assinaturas e fixos',
  });
}

export async function createRecurringTransaction(data: Record<string, unknown>) {
  return apiRequest<RecurringTransaction>('/recurring', {
    method: 'POST',
    body: data,
    fallbackError: 'Falha ao criar recorrência',
  });
}

export async function updateRecurringTransaction(id: string, data: Record<string, unknown>) {
  return apiRequest<RecurringTransaction>(`/recurring/${id}`, {
    method: 'PUT',
    body: data,
    fallbackError: 'Falha ao atualizar recorrência',
  });
}

export async function toggleRecurringTransaction(id: string) {
  return apiRequest(`/recurring/${id}/toggle`, {
    method: 'PATCH',
    fallbackError: 'Falha ao alterar status da recorrência',
  });
}

export async function deleteRecurringTransaction(id: string) {
  return apiRequest(`/recurring/${id}`, {
    method: 'DELETE',
    fallbackError: 'Falha ao excluir recorrência',
  });
}

export async function generateRecurringForMonth(month: string) {
  return apiRequest<{
    message: string;
    createdCount: number;
    skippedCount: number;
    transactions: Transaction[];
  }>('/recurring/generate-month', {
    method: 'POST',
    body: { month },
    fallbackError: 'Falha ao sincronizar recorrências no mês',
  });
}
