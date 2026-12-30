import {
  getDateKeyInTz,
  getPeriodInTz,
  getPreviousPeriod,
  shiftDateKey,
  zonedDateTimeToUtcIso,
} from '@myfin/shared';
import { loadConfig } from '../config.js';
import { DatabaseManager } from '../database/connection.js';
import { runMigrations } from '../database/migrate.js';
import { WalletService } from '../services/walletService.js';
import { CategoryService } from '../services/categoryService.js';
import { TransactionService } from '../services/transactionService.js';
import { BudgetService } from '../services/budgetService.js';
import { GoalService } from '../services/goalService.js';
import { BillService } from '../services/billService.js';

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
  const goalService = new GoalService(dbManager);
  const billService = new BillService(dbManager);

  const existingWallets = await walletService.listWallets(user.id, true);
  if (existingWallets.length > 0) {
    console.log('Wallets already exist; skipping dev seed to avoid duplicating records.');
    dbManager.close();
    return;
  }

  const tz = user.timezone || 'Asia/Jakarta';
  const todayKey = getDateKeyInTz(new Date(), tz);
  const currentPeriod = getPeriodInTz(new Date(), tz);
  const prevPeriod = getPreviousPeriod(currentPeriod);
  const clampCurrentDay = (day: number) => {
    const maxDay = Number(todayKey.slice(8, 10));
    return `${currentPeriod}-${String(Math.min(day, Math.max(1, maxDay))).padStart(2, '0')}`;
  };

  const mandiri = await walletService.createWallet(user.id, {
    name: 'Mandiri',
    type: 'bank',
    openingBalance: 1_500_000,
    openingBalanceDate: `${prevPeriod}-01`,
    icon: 'landmark',
    color: '#58836A',
  });
  const gopay = await walletService.createWallet(user.id, {
    name: 'GoPay',
    type: 'ewallet',
    openingBalance: 500_000,
    openingBalanceDate: `${prevPeriod}-01`,
    icon: 'smartphone',
    color: '#7CC6A4',
  });
  const cash = await walletService.createWallet(user.id, {
    name: 'Cash',
    type: 'cash',
    openingBalance: 650_000,
    openingBalanceDate: `${prevPeriod}-01`,
    icon: 'banknote',
    color: '#A5E9B5',
  });

  const cats = await categoryService.listCategories(user.id);
  const catId = (name: string) => cats.find((c) => c.name === name)?.id ?? null;

  const sampleTx = [
    // Previous month transactions (for MoM comparison & historical navigation)
    { type: 'income' as const, amount: 7_300_000, walletId: mandiri.id, cat: 'Salary', merchant: 'Monthly Salary', date: `${prevPeriod}-01`, time: '09:00' },
    { type: 'expense' as const, amount: 760_000, walletId: mandiri.id, cat: 'Groceries', merchant: 'Belanja Bulanan', date: `${prevPeriod}-03`, time: '14:00' },
    { type: 'expense' as const, amount: 410_000, walletId: gopay.id, cat: 'Transport', merchant: 'Transportasi', date: `${prevPeriod}-06`, time: '08:30' },
    { type: 'expense' as const, amount: 840_000, walletId: mandiri.id, cat: 'Food & Drinks', merchant: 'Makan & Kopi', date: `${prevPeriod}-08`, time: '12:30' },
    { type: 'expense' as const, amount: 350_000, walletId: mandiri.id, cat: 'Bills', merchant: 'Tagihan Internet', date: `${prevPeriod}-11`, time: '10:00' },
    { type: 'expense' as const, amount: 540_000, walletId: mandiri.id, cat: 'Shopping', merchant: 'Belanja Online', date: `${prevPeriod}-13`, time: '19:15' },
    { type: 'expense' as const, amount: 320_000, walletId: cash.id, cat: 'Food & Drinks', merchant: 'Makan di Luar', date: `${prevPeriod}-18`, time: '20:00' },
    // Current month transactions
    { type: 'income' as const, amount: 7_500_000, walletId: mandiri.id, cat: 'Salary', merchant: 'Monthly Salary', date: clampCurrentDay(1), time: '09:00' },
    { type: 'income' as const, amount: 600_000, walletId: mandiri.id, cat: 'Freelance', merchant: 'UI Consultation', date: clampCurrentDay(10), time: '16:30' },
    { type: 'transfer' as const, amount: 500_000, walletId: mandiri.id, destId: gopay.id, merchant: 'Top up GoPay', date: clampCurrentDay(2), time: '10:00' },
    { type: 'transfer' as const, amount: 500_000, walletId: mandiri.id, destId: cash.id, merchant: 'ATM Cash Withdrawal', date: clampCurrentDay(5), time: '14:15' },
    { type: 'expense' as const, amount: 1_200_000, walletId: mandiri.id, cat: 'Bills', merchant: 'PLN & Internet Home', date: clampCurrentDay(5), time: '11:00' },
    { type: 'expense' as const, amount: 420_000, walletId: mandiri.id, cat: 'Groceries', merchant: 'Superindo Weekly', date: shiftDateKey(todayKey, -6), time: '18:20' },
    { type: 'expense' as const, amount: 650_000, walletId: mandiri.id, cat: 'Shopping', merchant: 'Uniqlo Essentials', date: shiftDateKey(todayKey, -5), time: '15:10' },
    { type: 'expense' as const, amount: 185_000, walletId: gopay.id, cat: 'Food & Drinks', merchant: 'Sate Khas Senayan', date: shiftDateKey(todayKey, -4), time: '19:30' },
    { type: 'expense' as const, amount: 120_000, walletId: cash.id, cat: 'Transport', merchant: 'SPBU Pertamina', date: shiftDateKey(todayKey, -3), time: '08:40' },
    { type: 'expense' as const, amount: 245_000, walletId: mandiri.id, cat: 'Food & Drinks', merchant: 'Ramen Ya & Dessert', date: shiftDateKey(todayKey, -2), time: '13:00' },
    { type: 'expense' as const, amount: 72_000, walletId: gopay.id, cat: 'Food & Drinks', merchant: 'Kopi Kenangan', date: shiftDateKey(todayKey, -1), time: '10:15' },
    { type: 'expense' as const, amount: 28_000, walletId: gopay.id, cat: 'Food & Drinks', merchant: 'Coffee Shop', date: todayKey, time: '08:30' },
    { type: 'expense' as const, amount: 18_000, walletId: gopay.id, cat: 'Transport', merchant: 'GrabBike', date: todayKey, time: '09:10' },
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

  // Budgets (current & previous month)
  await budgetService.upsertBudget(user.id, { period: prevPeriod, categoryId: null, amount: 4_200_000 }, tz);
  await budgetService.upsertBudget(user.id, { period: currentPeriod, categoryId: null, amount: 5_000_000 }, tz);
  const foodId = catId('Food & Drinks');
  const transportId = catId('Transport');
  const shoppingId = catId('Shopping');
  const billsId = catId('Bills');
  const subsId = catId('Subscription');
  if (foodId) await budgetService.upsertBudget(user.id, { period: currentPeriod, categoryId: foodId, amount: 1_500_000 }, tz);
  if (transportId) await budgetService.upsertBudget(user.id, { period: currentPeriod, categoryId: transportId, amount: 500_000 }, tz);
  if (shoppingId) await budgetService.upsertBudget(user.id, { period: currentPeriod, categoryId: shoppingId, amount: 1_000_000 }, tz);
  if (billsId) await budgetService.upsertBudget(user.id, { period: currentPeriod, categoryId: billsId, amount: 1_200_000 }, tz);

  // Saving Goals
  await goalService.createGoal(user.id, {
    name: 'Dana darurat',
    targetAmount: 10_000_000,
    savedAmount: 3_500_000,
    targetDate: shiftDateKey(todayKey, 180),
    icon: 'shield',
    color: '#b9edc8',
  });
  await goalService.createGoal(user.id, {
    name: 'Laptop baru',
    targetAmount: 12_000_000,
    savedAmount: 4_200_000,
    targetDate: shiftDateKey(todayKey, 240),
    icon: 'laptop',
    color: '#89c49d',
  });
  await goalService.createGoal(user.id, {
    name: 'Liburan',
    targetAmount: 3_000_000,
    savedAmount: 1_800_000,
    targetDate: shiftDateKey(todayKey, 100),
    icon: 'plane',
    color: '#7dc7b8',
  });

  // Scheduled Bills
  if (billsId) {
    await billService.createBill(
      user.id,
      {
        name: 'Internet rumah',
        amount: 350_000,
        dueDate: shiftDateKey(todayKey, 2),
        frequency: 'monthly',
        walletId: mandiri.id,
        categoryId: billsId,
        icon: 'wifi',
      },
      tz
    );
  }
  if (subsId) {
    await billService.createBill(
      user.id,
      {
        name: 'Spotify',
        amount: 54_900,
        dueDate: shiftDateKey(todayKey, 4),
        frequency: 'monthly',
        walletId: mandiri.id,
        categoryId: subsId,
        icon: 'music',
      },
      tz
    );
    await billService.createBill(
      user.id,
      {
        name: 'Cloud hosting',
        amount: 150_000,
        dueDate: shiftDateKey(todayKey, 6),
        frequency: 'monthly',
        walletId: mandiri.id,
        categoryId: subsId,
        icon: 'cloud',
      },
      tz
    );
  }

  console.log(`Seeded development demo data for "${user.username}".`);
  dbManager.close();
}

main().catch((err) => {
  console.error('Dev seed failed:', err);
  process.exit(1);
});
