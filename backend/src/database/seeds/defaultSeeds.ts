import crypto from 'node:crypto';
import type { DbExecutor } from '../connection.js';

export interface DefaultCategoryDef {
  name: string;
  transactionType: 'income' | 'expense';
  icon: string;
  color: string;
  keywords?: string[];
}

export const DEFAULT_CATEGORIES: DefaultCategoryDef[] = [
  {
    name: 'Food & Drinks',
    transactionType: 'expense',
    icon: 'utensils',
    color: '#A5E9B5',
    keywords: [
      'kopi kenangan',
      'starbucks',
      'fore coffee',
      'janji jiwa',
      'gofood',
      'grabfood',
      'shopeefood',
      'coffee',
      'cafe',
      'warung',
      'resto',
      'restaurant',
      'makan',
      'bakmi',
      'nasi',
      'ayam',
      'mixue',
      'chatime',
      'hokben',
      'mcd',
      'kfc',
    ],
  },
  {
    name: 'Transport',
    transactionType: 'expense',
    icon: 'car',
    color: '#7EC8A2',
    keywords: [
      'grabbike',
      'grabcar',
      'goride',
      'gocar',
      'bluebird',
      'spbu',
      'pertamina',
      'shell',
      'bensin',
      'parkir',
      'tol',
      'transjakarta',
      'mrt',
      'krl',
      'commuter',
      'kai',
    ],
  },
  {
    name: 'Shopping',
    transactionType: 'expense',
    icon: 'shopping-bag',
    color: '#B9EDC8',
    keywords: ['shopee', 'tokopedia', 'lazada', 'blibli', 'uniqlo', 'zara', 'miniso', 'ikea', 'ace hardware'],
  },
  {
    name: 'Groceries',
    transactionType: 'expense',
    icon: 'shopping-cart',
    color: '#8CD1A6',
    keywords: ['indomaret', 'alfamart', 'alfamidi', 'superindo', 'hypermart', 'transmart', 'ranch market', 'farmers market', 'pasar', 'sayurbox'],
  },
  {
    name: 'Entertainment',
    transactionType: 'expense',
    icon: 'film',
    color: '#9EC5B0',
    keywords: ['xxi', 'cgv', 'cinepolis', 'bioskop', 'steam', 'playstation', 'karaoke', 'tiket'],
  },
  {
    name: 'Education',
    transactionType: 'expense',
    icon: 'book-open',
    color: '#7AB299',
    keywords: ['gramedia', 'udemy', 'coursera', 'buku', 'kursus', 'tuition', 'kampus'],
  },
  {
    name: 'Health',
    transactionType: 'expense',
    icon: 'heart-pulse',
    color: '#E5B4A8',
    keywords: ['apotek', 'kimia farma', 'k24', 'halodoc', 'klinik', 'rumah sakit', 'dokter', 'guardian', 'watsons', 'pharmacy'],
  },
  {
    name: 'Bills',
    transactionType: 'expense',
    icon: 'receipt',
    color: '#F0B2A4',
    keywords: ['pln', 'listrik', 'pdam', 'indihome', 'biznet', 'first media', 'telkomsel', 'xl', 'indosat', 'by.u', 'pulsa', 'paket data', 'bpjs', 'biaya admin', 'transfer fee'],
  },
  {
    name: 'Subscription',
    transactionType: 'expense',
    icon: 'repeat',
    color: '#A7D7C5',
    keywords: ['netflix', 'spotify', 'youtube premium', 'apple', 'icloud', 'google one', 'chatgpt', 'notion', 'disney'],
  },
  {
    name: 'Family',
    transactionType: 'expense',
    icon: 'users',
    color: '#C5E1C5',
    keywords: ['keluarga', 'orang tua', 'ibu', 'ayah', 'family'],
  },
  {
    name: 'Personal Care',
    transactionType: 'expense',
    icon: 'sparkles',
    color: '#D5E8D4',
    keywords: ['barbershop', 'salon', 'laundry', 'skincare', 'gym', 'fitness'],
  },
  {
    name: 'Travel',
    transactionType: 'expense',
    icon: 'plane',
    color: '#88C0B0',
    keywords: ['traveloka', 'tiket.com', 'garuda', 'citilink', 'lion air', 'airasia', 'hotel', 'airbnb', 'agoda'],
  },
  {
    name: 'Other',
    transactionType: 'expense',
    icon: 'circle-dot',
    color: '#6C8476',
    keywords: [],
  },
  { name: 'Salary', transactionType: 'income', icon: 'briefcase', color: '#A5E9B5', keywords: ['gaji', 'salary', 'payroll'] },
  { name: 'Allowance', transactionType: 'income', icon: 'wallet', color: '#8EDAA3', keywords: ['uang saku', 'allowance'] },
  { name: 'Freelance', transactionType: 'income', icon: 'laptop', color: '#B9EDC8', keywords: ['freelance', 'project', 'invoice'] },
  { name: 'Reimbursement', transactionType: 'income', icon: 'rotate-ccw', color: '#7CC6A4', keywords: ['reimburse', 'refund', 'claim'] },
  { name: 'Bonus', transactionType: 'income', icon: 'gift', color: '#C6F2D3', keywords: ['bonus', 'thr', 'insentif'] },
  { name: 'Other Income', transactionType: 'income', icon: 'plus-circle', color: '#58836A', keywords: [] },
];

export async function seedDefaultCategoriesAndRules(tx: DbExecutor, userId: string): Promise<void> {
  const now = new Date().toISOString();

  for (const def of DEFAULT_CATEGORIES) {
    const id = crypto.randomUUID();
    await tx.execute(
      `INSERT OR IGNORE INTO categories (id, user_id, name, transaction_type, icon, color, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, userId, def.name, def.transactionType, def.icon, def.color, now, now]
    );

    const catRow = await tx.queryOne<{ id: string }>(
      'SELECT id FROM categories WHERE user_id = ? AND name = ? AND transaction_type = ?',
      [userId, def.name, def.transactionType]
    );

    if (catRow && def.keywords) {
      for (const kw of def.keywords) {
        await tx.execute(
          `INSERT OR IGNORE INTO merchant_rules (id, user_id, merchant_pattern, category_id, match_type, priority, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'keyword', 10, ?, ?)`,
          [crypto.randomUUID(), userId, kw, catRow.id, now, now]
        );
      }
    }
  }
}
