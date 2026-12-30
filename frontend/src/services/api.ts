import type {
  AnalyticsOverview,
  BillFrequency,
  BudgetItem,
  BudgetsResponse,
  Category,
  CategoryBreakdownItem,
  InputSource,
  MatchType,
  MerchantRule,
  MoneyFlowResponse,
  MonthlyRecapResponse,
  SavingGoal,
  SavingGoalsResponse,
  ScheduledBill,
  ScheduledBillsResponse,
  SpendingCalendarResponse,
  SpendingPaceResponse,
  ThemeMode,
  Transaction,
  TransactionType,
  TrendPoint,
  UserProfile,
  Wallet,
  WalletAnalyticsItem,
  WalletDetail,
  WalletType,
} from '@myfin/shared';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let csrfTokenStore = '';

export function setCsrfToken(token: string) {
  csrfTokenStore = token;
}

export function getCsrfToken(): string {
  return csrfTokenStore;
}

async function request<T>(
  path: string,
  options: RequestInit & { isFormData?: boolean } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!options.isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfTokenStore) {
    headers.set('X-CSRF-Token', csrfTokenStore);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      navigator.onLine
        ? 'Could not reach MYFIN server. Please try again.'
        : 'You appear to be offline. Financial data requires a connection to your MYFIN server.'
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    if (contentType.includes('application/json')) {
      const errBody = await response.json().catch(() => null);
      throw new ApiError(
        response.status,
        errBody?.error?.code || 'REQUEST_FAILED',
        errBody?.error?.message || `Request failed (${response.status})`
      );
    }
    throw new ApiError(response.status, 'REQUEST_FAILED', `Request failed (${response.status})`);
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }

  return (await response.text()) as unknown as T;
}

export const api = {
  // Auth
  authStatus: () =>
    request<{ initialized: boolean; webSetupEnabled: boolean; version: string }>('/api/auth/status'),
  setupAccount: (setupToken: string, username: string, password: string) =>
    request<{ user: UserProfile; csrfToken: string; expiresAt: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ setupToken, username, password }),
    }),
  me: () =>
    request<{ user: UserProfile; csrfToken: string; expiresAt: string; version: string }>(
      '/api/auth/me'
    ),
  login: (username: string, password: string) =>
    request<{ user: UserProfile; csrfToken: string; expiresAt: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  updateSettings: (data: {
    defaultWalletId?: string | null;
    timezone?: string;
    theme?: ThemeMode;
    retainReceipts?: boolean;
  }) =>
    request<{ user: UserProfile }>('/api/auth/settings', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Wallets
  listWallets: (includeArchived = false) =>
    request<{ wallets: Wallet[] }>(`/api/wallets?includeArchived=${includeArchived}`),
  getWallet: (id: string) => request<{ wallet: WalletDetail }>(`/api/wallets/${id}`),
  createWallet: (data: {
    name: string;
    type: WalletType;
    openingBalance: number;
    openingBalanceDate?: string;
    icon?: string;
    color?: string;
  }) =>
    request<{ wallet: Wallet }>('/api/wallets', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateWallet: (
    id: string,
    data: {
      name?: string;
      type?: WalletType;
      openingBalance?: number;
      openingBalanceDate?: string;
      icon?: string;
      color?: string;
    }
  ) =>
    request<{ wallet: Wallet }>(`/api/wallets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  archiveWallet: (id: string, isArchived = true) =>
    request<{ wallet: Wallet }>(`/api/wallets/${id}/archive`, {
      method: 'POST',
      body: JSON.stringify({ isArchived }),
    }),
  adjustWalletBalance: (id: string, targetBalance: number, reason: string) =>
    request<{ wallet: WalletDetail }>(`/api/wallets/${id}/adjust`, {
      method: 'POST',
      body: JSON.stringify({ targetBalance, reason }),
    }),

  // Categories
  listCategories: (includeArchived = false, type?: 'income' | 'expense') => {
    const qs = new URLSearchParams({ includeArchived: String(includeArchived) });
    if (type) qs.set('type', type);
    return request<{ categories: Category[] }>(`/api/categories?${qs.toString()}`);
  },
  createCategory: (data: {
    name: string;
    transactionType: 'income' | 'expense';
    icon?: string;
    color?: string;
  }) =>
    request<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCategory: (
    id: string,
    data: { name?: string; icon?: string; color?: string; isArchived?: boolean }
  ) =>
    request<{ category: Category }>(`/api/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Merchant rules
  listMerchantRules: () => request<{ rules: MerchantRule[] }>('/api/merchant-rules'),
  createMerchantRule: (data: {
    merchantPattern: string;
    categoryId: string;
    matchType: MatchType;
    priority?: number;
  }) =>
    request<{ rule: MerchantRule }>('/api/merchant-rules', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateMerchantRule: (
    id: string,
    data: { merchantPattern?: string; categoryId?: string; matchType?: MatchType; priority?: number }
  ) =>
    request<{ rule: MerchantRule }>(`/api/merchant-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteMerchantRule: (id: string) =>
    request<{ ok: boolean }>(`/api/merchant-rules/${id}`, { method: 'DELETE' }),

  // Transactions
  listTransactions: (params: {
    search?: string;
    type?: TransactionType;
    walletId?: string;
    categoryId?: string;
    startDate?: string;
    endDate?: string;
    sort?: 'newest' | 'oldest' | 'amount_desc' | 'amount_asc';
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return request<{ items: Transaction[]; total: number; limit: number; offset: number }>(
      `/api/transactions?${qs.toString()}`
    );
  },
  getTransaction: (id: string) => request<{ transaction: Transaction }>(`/api/transactions/${id}`),
  getTransactionSuggestions: () =>
    request<{
      recentCategoryIds: string[];
      recentMerchants: Array<{
        merchant: string;
        categoryId: string | null;
        walletId: string;
        transactionType: TransactionType;
      }>;
    }>('/api/transactions/suggestions'),
  createTransaction: (data: {
    transactionType: TransactionType;
    amount: number;
    walletId: string;
    destinationWalletId?: string | null;
    categoryId?: string | null;
    merchant: string;
    description?: string | null;
    notes?: string | null;
    transactionDatetime?: string;
    inputSource?: InputSource;
    idempotencyKey?: string;
    receiptReference?: string | null;
    transferFee?: number;
    feeCategoryId?: string | null;
    rememberMerchantRule?: boolean;
  }) =>
    request<{ transaction: Transaction; feeTransaction: Transaction | null; deduplicated: boolean }>(
      '/api/transactions',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  updateTransaction: (
    id: string,
    data: {
      transactionType?: TransactionType;
      amount?: number;
      walletId?: string;
      destinationWalletId?: string | null;
      categoryId?: string | null;
      merchant?: string;
      description?: string | null;
      notes?: string | null;
      transactionDatetime?: string;
    }
  ) =>
    request<{ transaction: Transaction }>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteTransaction: (id: string) =>
    request<{ ok: boolean }>(`/api/transactions/${id}`, { method: 'DELETE' }),

  // Budgets
  getBudgets: (period?: string) => {
    const qs = period ? `?period=${encodeURIComponent(period)}` : '';
    return request<BudgetsResponse>(`/api/budgets${qs}`);
  },
  upsertBudget: (data: { period: string; categoryId?: string | null; amount: number }) =>
    request<{ budget: BudgetItem }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateBudget: (id: string, amount: number) =>
    request<{ budget: BudgetItem }>(`/api/budgets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ amount }),
    }),
  deleteBudget: (id: string) =>
    request<{ ok: boolean }>(`/api/budgets/${id}`, { method: 'DELETE' }),

  // Analytics
  getAnalyticsOverview: (params: {
    range?: 'week' | 'month' | 'year' | 'custom';
    period?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    return request<AnalyticsOverview>(`/api/analytics/overview?${qs.toString()}`);
  },
  getAnalyticsCategories: (params: {
    range?: 'week' | 'month' | 'year' | 'custom';
    period?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    return request<{ totalExpense: number; categories: CategoryBreakdownItem[] }>(
      `/api/analytics/categories?${qs.toString()}`
    );
  },
  getAnalyticsTrends: (params: {
    range?: 'week' | 'month' | 'year' | 'custom';
    period?: string;
    startDate?: string;
    endDate?: string;
    granularity?: 'daily' | 'weekly' | 'monthly';
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    return request<{ granularity: 'daily' | 'weekly' | 'monthly'; points: TrendPoint[] }>(
      `/api/analytics/trends?${qs.toString()}`
    );
  },
  getAnalyticsWallets: (params: {
    range?: 'week' | 'month' | 'year' | 'custom';
    period?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    return request<{ wallets: WalletAnalyticsItem[] }>(
      `/api/analytics/wallets?${qs.toString()}`
    );
  },
  getSpendingCalendar: (period?: string) =>
    request<SpendingCalendarResponse>(
      `/api/analytics/calendar${period ? `?period=${encodeURIComponent(period)}` : ''}`
    ),
  getSpendingPace: (period?: string) =>
    request<SpendingPaceResponse>(
      `/api/analytics/pace${period ? `?period=${encodeURIComponent(period)}` : ''}`
    ),
  getMoneyFlow: (period?: string) =>
    request<MoneyFlowResponse>(
      `/api/analytics/flow${period ? `?period=${encodeURIComponent(period)}` : ''}`
    ),
  getMonthlyRecap: (period?: string) =>
    request<MonthlyRecapResponse>(
      `/api/analytics/recap${period ? `?period=${encodeURIComponent(period)}` : ''}`
    ),

  // Saving Goals
  listGoals: () => request<SavingGoalsResponse>('/api/goals'),
  createGoal: (data: {
    name: string;
    targetAmount: number;
    savedAmount?: number;
    targetDate?: string | null;
    icon?: string;
    color?: string;
  }) =>
    request<{ goal: SavingGoal }>('/api/goals', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateGoal: (
    id: string,
    data: {
      name?: string;
      targetAmount?: number;
      savedAmount?: number;
      targetDate?: string | null;
      icon?: string;
      color?: string;
    }
  ) =>
    request<{ goal: SavingGoal }>(`/api/goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  recordGoalProgress: (id: string, amount: number, direction: 'add' | 'subtract', note?: string) =>
    request<{ goal: SavingGoal }>(`/api/goals/${id}/progress`, {
      method: 'POST',
      body: JSON.stringify({ amount, direction, note }),
    }),
  deleteGoal: (id: string) => request<{ ok: boolean }>(`/api/goals/${id}`, { method: 'DELETE' }),

  // Scheduled Bills
  listBills: () => request<ScheduledBillsResponse>('/api/bills'),
  createBill: (data: {
    name: string;
    amount: number;
    dueDate: string;
    frequency: BillFrequency;
    walletId: string;
    categoryId: string;
    icon?: string;
  }) =>
    request<{ bill: ScheduledBill }>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateBill: (
    id: string,
    data: {
      name?: string;
      amount?: number;
      dueDate?: string;
      frequency?: BillFrequency;
      walletId?: string;
      categoryId?: string;
      icon?: string;
    }
  ) =>
    request<{ bill: ScheduledBill }>(`/api/bills/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  payBill: (
    id: string,
    data: {
      dueDate: string;
      amount?: number;
      walletId?: string;
      paidDate?: string;
      idempotencyKey?: string;
    }
  ) =>
    request<{ bill: ScheduledBill; transaction: Transaction }>(`/api/bills/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteBill: (id: string) => request<{ ok: boolean }>(`/api/bills/${id}`, { method: 'DELETE' }),

  // Data export & restore
  restoreDatabase: (file: File) => {
    const form = new FormData();
    form.append('confirm', 'RESTORE');
    form.append('backup', file);
    return request<{ ok: boolean; message: string; restoredSchemaVersion: number }>('/api/restore', {
      method: 'POST',
      body: form,
      isFormData: true,
    });
  },
};
