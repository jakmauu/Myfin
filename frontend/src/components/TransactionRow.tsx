import React from 'react';
import { ArrowDownLeft, ArrowLeftRight } from 'lucide-react';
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
  const amountCls = isTransfer ? 'neutral' : isIncome ? 'positive' : 'negative';

  const formattedAmount = isTransfer
    ? formatIDR(tx.amount)
    : isIncome
      ? formatIDR(tx.amount, { signed: true })
      : `−${formatIDR(tx.amount)}`;

  const subtitle = isTransfer
    ? `${tx.walletName || 'Dompet'} → ${tx.destinationWalletName || 'Dompet'}`
    : [tx.categoryName || 'Lainnya', showWallet ? tx.walletName : null]
        .filter(Boolean)
        .join(' · ');

  return (
    <button type="button" onClick={onClick} className="mf-row">
      <div
        className={`mf-row-icon ${isIncome ? 'positive' : isTransfer ? 'neutral' : ''}`}
        style={
          !isTransfer && !isIncome && tx.categoryColor
            ? { color: tx.categoryColor }
            : undefined
        }
      >
        {isTransfer ? (
          <ArrowLeftRight className="w-[19px] h-[19px]" />
        ) : isIncome ? (
          <ArrowDownLeft className="w-[19px] h-[19px]" />
        ) : (
          <DynamicIcon name={tx.categoryIcon} className="w-[19px] h-[19px]" />
        )}
      </div>

      <div className="mf-row-body">
        <div className="mf-row-title">{tx.merchant}</div>
        <div className="mf-row-sub">{subtitle}</div>
      </div>

      <div className={`mf-row-amount mono ${amountCls}`}>{formattedAmount}</div>
    </button>
  );
}
