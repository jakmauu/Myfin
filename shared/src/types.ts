export type TransactionType = 'income' | 'expense' | 'transfer';

export type WalletType = 'bank' | 'ewallet' | 'cash' | 'savings' | 'other';

export type InputSource = 'manual' | 'receipt_scan' | 'screenshot_scan' | 'csv_import';

export type MatchType = 'confirmed' | 'exact' | 'keyword';

export type ThemeMode = 'dark' | 'light';

export interface UserProfile {
  id: string;
  username: string;
  defaultWalletId: string | null;
  currency: string;
  timezone: string;
  theme: ThemeMode;
  retainReceipts: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  openingBalance: number;
  openingBalanceDate: string;
  currentBalance: number;
  icon: string;
  color: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WalletAdjustment {
  id: string;
  walletId: string;
  previousBalance: number;
  newBalance: number;
  delta: number;
  reason: string;
  adjustedAt: string;
  createdAt: string;
}

export interface WalletDetail extends Wallet {
  totalIncome: number;
  totalExpense: number;
  totalTransfersIn: number;
  totalTransfersOut: number;
  transactionCount: number;
  adjustments: WalletAdjustment[];
}

export interface Category {
  id: string;
  name: string;
  transactionType: 'income' | 'expense';
  icon: string;
  color: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  walletId: string;
  walletName?: string;
  destinationWalletId: string | null;
  destinationWalletName?: string | null;
  categoryId: string | null;
  categoryName?: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  transactionType: TransactionType;
  amount: number;
  merchant: string;
  description: string | null;
  notes: string | null;
  transactionDatetime: string;
  inputSource: InputSource;
  idempotencyKey: string | null;
  receiptReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantRule {
  id: string;
  merchantPattern: string;
  categoryId: string;
  categoryName?: string;
  matchType: MatchType;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export type BudgetStatus = 'normal' | 'approaching' | 'reached' | 'over';

export interface BudgetItem {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  period: string;
  amount: number;
  spent: number;
  remaining: number;
  utilizationPercent: number;
  status: BudgetStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetsResponse {
  period: string;
  overall: BudgetItem | null;
  categories: BudgetItem[];
  totalSpent: number;
  availablePeriods: string[];
}

export interface DailyActivityPoint {
  date: string;
  label: string;
  expense: number;
  income: number;
}

export interface CategoryBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  total: number;
  percentage: number;
  transactionCount: number;
}

export interface TrendPoint {
  bucket: string;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export interface WalletAnalyticsItem {
  walletId: string;
  walletName: string;
  walletType: WalletType;
  color: string;
  icon: string;
  currentBalance: number;
  expense: number;
  income: number;
  transfersIn: number;
  transfersOut: number;
  transactionCount: number;
}

export interface AnalyticsOverview {
  period: string;
  startDate: string;
  endDate: string;
  isPartialMonth: boolean;
  totalBalance: number;
  totalIncome: number;
  totalExpense: number;
  totalTransfers: number;
  netCashFlow: number;
  transactionCount: number;
  expenseCount: number;
  largestCategory: { name: string; amount: number; percentage: number } | null;
  highestSpendingDay: { date: string; amount: number } | null;
  averageDailySpending: number | null;
  recordedDaysCount: number;
  largestExpense: { id: string; merchant: string; amount: number; date: string } | null;
  mostFrequentMerchant: { merchant: string; count: number; totalAmount: number } | null;
  previousPeriodExpense: number | null;
  expenseChangePercent: number | null;
  budgetUtilization: {
    budgetAmount: number;
    spentAmount: number;
    utilizationPercent: number;
    status: BudgetStatus;
  } | null;
  last7Days: DailyActivityPoint[];
}

export interface OcrAmountCandidate {
  amount: number;
  rawText: string;
  line: string;
  score: number;
  reason: string;
}

export interface OcrParseResult {
  amount: number | null;
  amountCandidates: OcrAmountCandidate[];
  isAmountUncertain: boolean;
  merchant: string | null;
  date: string | null; // YYYY-MM-DD
  time: string | null; // HH:mm
  paymentMethodHint: string | null;
  referenceNumber: string | null;
  confidence: number; // 0-100
  rawText: string;
  warnings: string[];
}

export interface CategorizationResult {
  categoryId: string | null;
  categoryName: string | null;
  matchType: MatchType | 'uncategorized';
  matchedPattern: string | null;
  isUncertain: boolean;
}
