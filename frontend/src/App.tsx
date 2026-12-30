import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { TransactionsPage } from './pages/TransactionsPage';
import { TransactionFormPage } from './pages/TransactionFormPage';
import { ScanReceiptPage } from './pages/ScanReceiptPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SpendingCalendarPage } from './pages/SpendingCalendarPage';
import { SpendingPacePage } from './pages/SpendingPacePage';
import { MoneyFlowPage } from './pages/MoneyFlowPage';
import { MonthlyRecapPage } from './pages/MonthlyRecapPage';
import { BudgetsPage } from './pages/BudgetsPage';
import { SavingGoalsPage } from './pages/SavingGoalsPage';
import { UpcomingBillsPage } from './pages/UpcomingBillsPage';
import { WalletsPage } from './pages/WalletsPage';
import { WalletDetailPage } from './pages/WalletDetailPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { MerchantRulesPage } from './pages/MerchantRulesPage';
import { SettingsPage } from './pages/SettingsPage';

function SplashScreen() {
  return (
    <div
      className="min-h-dvh flex flex-col items-center justify-center gap-3.5"
      style={{ backgroundColor: 'var(--bg)' }}
    >
      <img
        src="/logo.png"
        alt="MYFIN logo"
        className="w-16 h-16 rounded-2xl object-cover border"
        style={{
          borderColor: 'var(--edge)',
          boxShadow: '0 5px 0 #0a120e, 0 12px 24px #0004',
        }}
      />
      <div className="text-sm font-medium" style={{ color: 'var(--muted)' }}>
        Memuat MYFIN...
      </div>
    </div>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SplashScreen />;
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/transactions/new" element={<TransactionFormPage />} />
        <Route path="/transactions/edit/:id" element={<TransactionFormPage />} />
        <Route path="/scan" element={<ScanReceiptPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/analytics/calendar" element={<SpendingCalendarPage />} />
        <Route path="/analytics/pace" element={<SpendingPacePage />} />
        <Route path="/analytics/flow" element={<MoneyFlowPage />} />
        <Route path="/analytics/recap" element={<MonthlyRecapPage />} />
        <Route path="/budgets" element={<BudgetsPage />} />
        <Route path="/budgets/goals" element={<SavingGoalsPage />} />
        <Route path="/budgets/bills" element={<UpcomingBillsPage />} />
        <Route path="/wallets" element={<WalletsPage />} />
        <Route path="/wallets/:id" element={<WalletDetailPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/merchant-rules" element={<MerchantRulesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
