import { describe, expect, it } from 'vitest';
import {
  formatIDR,
  parseIDRInput,
  parseReceiptText,
  suggestCategory,
  zonedDateTimeToUtcIso,
  getDateKeyInTz,
  getPeriodUtcRange,
} from '../index.js';
import type { Category, MerchantRule } from '../types.js';

describe('currency formatting', () => {
  it('formats positive, negative, and signed IDR amounts cleanly', () => {
    expect(formatIDR(25000)).toBe('Rp25.000');
    expect(formatIDR(125500)).toBe('Rp125.500');
    expect(formatIDR(4850000)).toBe('Rp4.850.000');
    expect(formatIDR(-28000)).toBe('-Rp28.000');
    expect(formatIDR(5000000, { signed: true })).toBe('+Rp5.000.000');
  });

  it('parses IDR input strings to positive integers', () => {
    expect(parseIDRInput('Rp 45.000')).toBe(45000);
    expect(parseIDRInput('0')).toBeNull();
    expect(parseIDRInput('abc')).toBeNull();
  });
});

describe('timezone date helpers', () => {
  it('respects Asia/Jakarta vs Asia/Makassar day boundaries', () => {
    // 2026-12-29T16:30:00Z is 23:30 WIB (Dec 29) and 00:30 WITA (Dec 30)
    const utcIso = '2026-12-29T16:30:00.000Z';
    expect(getDateKeyInTz(utcIso, 'Asia/Jakarta')).toBe('2026-12-29');
    expect(getDateKeyInTz(utcIso, 'Asia/Makassar')).toBe('2026-12-30');
  });

  it('converts local date/time in Asia/Jakarta to UTC ISO', () => {
    expect(zonedDateTimeToUtcIso('2026-12-29', '14:20', 'Asia/Jakarta')).toBe(
      '2026-12-29T07:20:00.000Z'
    );
    expect(zonedDateTimeToUtcIso('2026-12-29', '14:20', 'Asia/Makassar')).toBe(
      '2026-12-29T06:20:00.000Z'
    );
  });

  it('computes month UTC ranges cleanly for Asia/Jakarta', () => {
    const range = getPeriodUtcRange('2026-12', 'Asia/Jakarta');
    expect(range.startIso).toBe('2026-11-30T17:00:00.000Z');
    expect(range.endIso).toBe('2026-12-31T17:00:00.000Z');
  });
});

describe('OCR receipt parser', () => {
  it('parses Livin by Mandiri QRIS receipt and ignores saldo/ref/discount', () => {
    const sample = `
      Livin' by Mandiri
      Pembayaran Berhasil
      29 Des 2026 14:20 WIB
      Penerima: Kopi Kenangan Grand Indonesia
      No. Ref: 202612291420998811
      No. Rekening: 1300019283746
      Subtotal Rp50.000
      Diskon -Rp5.000
      Total Bayar Rp45.000
      Sisa Saldo Rp3.155.000
    `;
    const parsed = parseReceiptText(sample, 95);
    expect(parsed.amount).toBe(45000);
    expect(parsed.isAmountUncertain).toBe(false);
    expect(parsed.merchant).toBe('Kopi Kenangan Grand Indonesia');
    expect(parsed.date).toBe('2026-12-29');
    expect(parsed.time).toBe('14:20');
    expect(parsed.paymentMethodHint).toBe('Mandiri');
    expect(parsed.referenceNumber).toBe('202612291420998811');
  });

  it('flags ambiguity when multiple similar unlabeled totals exist', () => {
    const ambiguous = `
      Warung Nusantara
      Nasi Goreng Rp35.000
      Es Teh Rp10.000
      Rp45.000
      Rp50.000
    `;
    const parsed = parseReceiptText(ambiguous, 80);
    expect(parsed.isAmountUncertain).toBe(true);
    expect(parsed.amountCandidates.length).toBeGreaterThan(1);
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });

  it('parses GoPay screenshot format', () => {
    const gopay = `
      GoPay
      Transaksi Berhasil
      Bayar ke
      Starbucks Reserve
      Nominal Transaksi
      Rp68.000
      Tanggal 28/12/2026 09:15
      Saldo GoPay Rp582.000
    `;
    const parsed = parseReceiptText(gopay, 92);
    expect(parsed.amount).toBe(68000);
    expect(parsed.merchant).toBe('Starbucks Reserve');
    expect(parsed.date).toBe('2026-12-28');
    expect(parsed.time).toBe('09:15');
    expect(parsed.paymentMethodHint).toBe('GoPay');
  });
});

describe('deterministic rule-based categorizer', () => {
  const categories: Category[] = [
    { id: 'c1', name: 'Food & Drinks', transactionType: 'expense', icon: 'coffee', color: '#A5E9B5', isArchived: false, createdAt: '', updatedAt: '' },
    { id: 'c2', name: 'Transport', transactionType: 'expense', icon: 'car', color: '#7CC6A4', isArchived: false, createdAt: '', updatedAt: '' },
    { id: 'c3', name: 'Shopping', transactionType: 'expense', icon: 'shopping-bag', color: '#8BB8A8', isArchived: false, createdAt: '', updatedAt: '' },
  ];

  const rules: MerchantRule[] = [
    { id: 'r1', merchantPattern: 'kopi', categoryId: 'c1', matchType: 'keyword', priority: 10, createdAt: '', updatedAt: '' },
    { id: 'r2', merchantPattern: 'kopi kenangan', categoryId: 'c3', matchType: 'confirmed', priority: 10, createdAt: '', updatedAt: '' },
    { id: 'r3', merchantPattern: 'grabbike', categoryId: 'c2', matchType: 'keyword', priority: 10, createdAt: '', updatedAt: '' },
  ];

  it('prioritizes confirmed merchant mapping over keyword match', () => {
    const res = suggestCategory('Kopi Kenangan', rules, categories, 'expense');
    expect(res.categoryId).toBe('c3');
    expect(res.matchType).toBe('confirmed');
    expect(res.isUncertain).toBe(false);
  });

  it('falls back to keyword match and marks as suggestion', () => {
    const res = suggestCategory('GrabBike Sudirman', rules, categories, 'expense');
    expect(res.categoryId).toBe('c2');
    expect(res.matchType).toBe('keyword');
    expect(res.isUncertain).toBe(true);
  });

  it('returns uncategorized when no rule matches', () => {
    const res = suggestCategory('Unknown Corner Store', rules, categories, 'expense');
    expect(res.categoryId).toBeNull();
    expect(res.matchType).toBe('uncategorized');
    expect(res.isUncertain).toBe(true);
  });
});
