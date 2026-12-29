import { zonedDateTimeToUtcIso } from '@myfin/shared';
import { loadConfig } from '../config.js';
import { DatabaseManager } from '../database/connection.js';
import { runMigrations } from '../database/migrate.js';
import { WalletService } from '../services/walletService.js';
import { CategoryService } from '../services/categoryService.js';
import { TransactionService } from '../services/transactionService.js';
import { BudgetService } from '../services/budgetService.js';

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to seed demo data in production.');
    process.exit(1);
  }

  const config = loadConfig();
  const dbManager = new DatabaseManager({
    databasePath: config.databasePath,
    tursoDatabaseUrl: config.tursoDatabaseUrl,
    tursoAuthToken: config.tursoAuthToken,
  });
  await runMigrations(dbManager);

  const user = await dbManager.queryOne<{ id: string; username: string; timezone: string }>(
    'SELECT id, username, timezone FROM users LIMIT 1'
  );

  if (!user) {
    console.error('No user found. Run `npm run setup-user` first.');
    process.exit(1);
  }

  const walletService = new WalletService(dbManager);
  const categoryService = new CategoryService(dbManager);
  const txService = new TransactionService(dbManager);
  const budgetService = new BudgetService(dbManager);

  const existingWallets = await walletService.listWallets(user.id, true);
  if (existingWallets.length > 0) {
    console.log('Wallets already exist; skipping dev seed to avoid duplicating records.');
    dbManager.close();
    return;
  }

  const tz = user.timezone || 'Asia/Jakarta';
  const mandiri = await walletService.createWallet(user.id, {
    name: 'Mandiri',
    type: 'bank',
    openingBalance: 1_500_000,
    openingBalanceDate: '2026-12-01',
    icon: 'landmark',
    color: '#58836A',
  });
  const gopay = await walletService.createWallet(user.id, {
    name: 'GoPay',
    type: 'ewallet',
    openingBalance: 500_000,
    openingBalanceDate: '2026-12-01',
    icon: 'smartphone',
    color: '#7CC6A4',
  });
  const cash = await walletService.createWallet(user.id, {
    name: 'Cash',
    type: 'cash',
    openingBalance: 650_000,
    openingBalanceDate: '2026-12-01',
    icon: 'banknote',
    color: '#A5E9B5',
  });

  const cats = await categoryService.listCategories(user.id);
  const catId = (name: string) => cats.find((c) => c.name === name)?.id ?? null;

  const sampleTx = [
    { type: 'income' as const, amount: 7_500_000, walletId: mandiri.id, cat: 'Salary', merchant: 'Monthly Salary', date: '2026-12-01', time: '09:00' },
    { type: 'income' as const, amount: 600_000, walletId: mandiri.id, cat: 'Freelance', merchant: 'UI Consultation', date: '2026-12-12', time: '16:30' },
    { type: 'transfer' as const, amount: 500_000, walletId: mandiri.id, destId: gopay.id, merchant: 'Top up GoPay', date: '2026-12-02', time: '10:00' },
    { type: 'transfer' as const, amount: 500_000, walletId: mandiri.id, destId: cash.id, merchant: 'ATM Cash Withdrawal', date: '2026-12-05', time: '14:15' },
    { type: 'expense' as const, amount: 1_200_000, walletId: mandiri.id, cat: 'Bills', merchant: 'PLN & Internet Home', date: '2026-12-05', time: '11:00' },
    { type: 'expense' as const, amount: 420_000, walletId: mandiri.id, cat: 'Groceries', merchant: 'Superindo Weekly', date: '2026-12-14', time: '18:20' },
    { type: 'expense' as const, amount: 650_000, walletId: mandiri.id, cat: 'Shopping', merchant: 'Uniqlo Essentials', date: '2026-12-23', time: '15:10' },
    { type: 'expense' as const, amount: 185_000, walletId: gopay.id, cat: 'Food & Drinks', merchant: 'Sate Khas Senayan', date: '2026-12-24', time: '19:30' },
    { type: 'expense' as const, amount: 120_000, walletId: cash.id, cat: 'Transport', merchant: 'SPBU Pertamina', date: '2026-12-25', time: '08:40' },
    { type: 'expense' as const, amount: 245_000, walletId: mandiri.id, cat: 'Food & Drinks', merchant: 'Ramen Ya & Dessert', date: '2026-12-26', time: '13:00' },
    { type: 'expense' as const, amount: 312_000, walletId: mandiri.id, cat: 'Transport', merchant: 'GrabCar & Airport Toll', date: '2026-12-27', time: '17:45' },
    { type: 'expense' as const, amount: 72_000, walletId: gopay.id, cat: 'Food & Drinks', merchant: 'Kopi Kenangan', date: '2026-12-28', time: '10:15' },
    { type: 'expense' as const, amount: 28_000, walletId: gopay.id, cat: 'Food & Drinks', merchant: 'Coffee Shop', date: '2026-12-29', time: '08:30' },
    { type: 'expense' as const, amount: 18_000, walletId: gopay.id, cat: 'Transport', merchant: 'GrabBike', date: '2026-12-29', time: '09:10' },
  ];

  for (const t of sampleTx) {
    await txService.createTransaction(user.id, {
      transactionType: t.type,
      amount: t.amount,
      walletId: t.walletId,
      destinationWalletId: t.destId ?? null,
      categoryId: t.cat ? catId(t.cat) : null,
      merchant: t.merchant,
      transactionDatetime: zonedDateTimeToUtcIso(t.date, t.time, tz),
      inputSource: 'manual',
    });
  }

  await budgetService.upsertBudget(user.id, { period: '2026-12', categoryId: null, amount: 5_000_000 }, tz);
  const foodId = catId('Food & Drinks');
  const transportId = catId('Transport');
  const shoppingId = catId('Shopping');
  const billsId = catId('Bills');
  if (foodId) await budgetService.upsertBudget(user.id, { period: '2026-12', categoryId: foodId, amount: 1_500_000 }, tz);
  if (transportId) await budgetService.upsertBudget(user.id, { period: '2026-12', categoryId: transportId, amount: 500_000 }, tz);
  if (shoppingId) await budgetService.upsertBudget(user.id, { period: '2026-12', categoryId: shoppingId, amount: 1_000_000 }, tz);
  if (billsId) await budgetService.upsertBudget(user.id, { period: '2026-12', categoryId: billsId, amount: 1_200_000 }, tz);

  console.log(`Seeded development demo data for "${user.username}".`);
  dbManager.close();
}

main().catch((err) => {
  console.error('Dev seed failed:', err);
  process.exit(1);
});
