import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type { Transaction } from '@myfin/shared';
import { formatIDR } from '@myfin/shared';
import { DynamicIcon } from './Icon';

export function TransactionRow({
  tx,
  onClick,
  showWallet = true,
}: {
  tx: Transaction;
  onClick?: () => void;
  showWallet?: boolean;
}) {
  const isTransfer = tx.transactionType === 'transfer';
  const isIncome = tx.transactionType === 'income';
  const amountColor = isTransfer
    ? 'var(--color-transfer)'
    : isIncome
      ? 'var(--color-income)'
      : 'var(--color-expense)';

  const formattedAmount = isTransfer
    ? formatIDR(tx.amount)
    : isIncome
      ? formatIDR(tx.amount, { signed: true })
      : formatIDR(-tx.amount);

  const subtitle = isTransfer
    ? `${tx.walletName || 'Wallet'} → ${tx.destinationWalletName || 'Wallet'}`
    : [tx.categoryName || 'Uncategorized', showWallet ? tx.walletName : null]
        .filter(Boolean)
        .join(' · ');

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 py-3 px-2 -mx-2 rounded-xl text-left transition-colors hover:bg-white/[0.03] active:bg-white/[0.06] min-h-[56px]"
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        style={{
          backgroundColor: 'var(--bg-card)',
          color: isTransfer
            ? 'var(--color-transfer)'
            : tx.categoryColor || 'var(--accent-primary)',
        }}
      >
        {isTransfer ? (
          <ArrowLeftRight className="w-4 h-4" />
        ) : (
          <DynamicIcon name={tx.categoryIcon} className="w-4 h-4" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate">{tx.merchant}</div>
        <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
          {subtitle}
        </div>
      </div>

      <div
        className="text-sm font-semibold tabular-nums shrink-0 text-right"
        style={{ color: amountColor }}
      >
        {formattedAmount}
      </div>
    </button>
  );
}
