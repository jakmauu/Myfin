import type { OcrAmountCandidate, OcrParseResult } from './types.js';

const MONTH_MAP: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, ags: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

const NEGATIVE_LINE_KEYWORDS = [
  'saldo',
  'sisa saldo',
  'balance',
  'remaining',
  'diskon',
  'discount',
  'hemat',
  'potongan',
  'voucher',
  'promo',
  'cashback',
  'poin',
  'point',
  'coins',
  'koin',
  'subtotal',
  'sub total',
  'sub-total',
  'pajak',
  'ppn',
  'tax',
  'pb1',
  'service',
  'kembalian',
  'kembali',
  'change',
  'no. ref',
  'no ref',
  'ref id',
  'referensi',
  'reference',
  'rekening',
  'account',
  'virtual account',
  'va number',
  'id transaksi',
  'transaction id',
  'order id',
  'invoice',
  'telp',
  'phone',
  'hp',
  'wa ',
  'npwp',
  'biaya admin',
  'admin fee',
  'fee',
];

const POSITIVE_TOTAL_KEYWORDS: Array<{ pattern: RegExp; weight: number; label: string }> = [
  { pattern: /\b(grand\s*total|total\s*bayar|total\s*pembayaran|total\s*tagihan|total\s*transaksi|total\s*belanja)\b/i, weight: 65, label: 'explicit total label' },
  { pattern: /\b(nominal\s*transaksi|nominal\s*transfer|nominal|jumlah\s*bayar|jumlah\s*transfer)\b/i, weight: 58, label: 'nominal/transfer label' },
  { pattern: /\b(total|jumlah|amount\s*paid|total\s*paid|paid|dibayar)\b/i, weight: 45, label: 'total/paid label' },
  { pattern: /\b(pembayaran\s*berhasil|transaksi\s*berhasil|transfer\s*berhasil|payment\s*successful)\b/i, weight: 30, label: 'payment confirmation context' },
];

const WALLET_HINTS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\b(livin|mandiri)\b/i, name: 'Mandiri' },
  { pattern: /\b(bca|m-bca|mybca)\b/i, name: 'BCA' },
  { pattern: /\b(bni|wondr)\b/i, name: 'BNI' },
  { pattern: /\b(bri|brimo)\b/i, name: 'BRI' },
  { pattern: /\b(gopay|go-pay)\b/i, name: 'GoPay' },
  { pattern: /\b(shopeepay|shopee\s*pay)\b/i, name: 'ShopeePay' },
  { pattern: /\b(dana)\b/i, name: 'DANA' },
  { pattern: /\b(ovo)\b/i, name: 'OVO' },
  { pattern: /\b(qris)\b/i, name: 'QRIS' },
  { pattern: /\b(tunai|cash)\b/i, name: 'Cash' },
];

const MERCHANT_SKIP_PATTERNS = [
  /^(pembayaran|transaksi|transfer|struk|receipt|invoice|bukti|nota|detail|rincian|berhasil|sukses|success|completed|lunas|paid)/i,
  /^(livin|bank\s*mandiri|bca|bni|bri|gopay|shopeepay|dana|ovo|qris)\b/i,
  /^(tanggal|date|waktu|time|no\.?\s*ref|ref|id\s*transaksi|order|total|subtotal|rp\.?\s*\d)/i,
  /^(jl\.|jalan|rt\s*\d|rw\s*\d|kec\.|kel\.|kota|jakarta|bandung|surabaya|makassar|telp|phone|www\.|http|@)/i,
  /^\d[\d\s\-./:,]+$/,
];

/**
 * Parses Indonesian/English currency numbers such as:
 * "Rp45.000", "Rp 1.250.000,00", "IDR 25,000", "45.000", "Rp28.500,-"
 */
export function parseRupiahToken(token: string): number | null {
  let cleaned = token
    .replace(/^(rp\.?|idr)\s*/i, '')
    .replace(/,-$/, '')
    .trim();

  if (!cleaned) return null;

  // Strip trailing decimal cents: ",00" or ".00" when preceded by separator
  cleaned = cleaned.replace(/([.,])00$/, '');

  // If mixed dots and commas, e.g. 1.250.000,50 -> drop decimal fraction
  if (cleaned.includes('.') && cleaned.includes(',')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      cleaned = cleaned.slice(0, lastComma);
    } else {
      cleaned = cleaned.slice(0, lastDot);
    }
  } else if (/,\d{1,2}$/.test(cleaned) && cleaned.indexOf(',') === cleaned.length - 3) {
    // e.g. "45000,00"
    cleaned = cleaned.slice(0, cleaned.lastIndexOf(','));
  }

  // Reject ungrouped long digit sequences that look like account/ref numbers (>= 9 digits without separators)
  if (/^\d{9,}$/.test(cleaned)) {
    return null;
  }

  // Reject malformed grouping like "12.34" or "2026" standalone year unless explicitly prefixed with Rp/IDR
  const hasCurrencyPrefix = /^(rp\.?|idr)/i.test(token.trim());
  const hasThousandsSep = /^\d{1,3}([.,]\d{3})+$/.test(cleaned);

  if (!hasCurrencyPrefix && !hasThousandsSep) {
    return null;
  }

  const digits = cleaned.replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(digits)) return null;

  const val = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(val) || val < 100 || val > 500_000_000) {
    return null;
  }

  return val;
}

function extractAmountCandidates(lines: string[]): OcrAmountCandidate[] {
  const candidates: OcrAmountCandidate[] = [];
  const tokenRegex = /(?:(?:rp\.?|idr)\s*)?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?(?:,-)?|(?:rp\.?|idr)\s*\d+(?:[.,]\d{2})?(?:,-)?/gi;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : '';
    const nextLine = i < lines.length - 1 ? lines[i + 1] : '';
    const lowerLine = line.toLowerCase();
    const lowerPrev = prevLine.toLowerCase();

    const matches = line.match(tokenRegex);
    if (!matches) continue;

    for (const raw of matches) {
      const amount = parseRupiahToken(raw);
      if (amount === null) continue;

      // Skip negative prefixed discounts like "-Rp5.000" when line mentions discount/promo/voucher
      const matchIdx = line.indexOf(raw);
      const charBefore = matchIdx > 0 ? line[matchIdx - 1] : '';
      const isNegativePrefixed = charBefore === '-';

      let score = 20;
      const reasons: string[] = [];

      if (/^(rp\.?|idr)/i.test(raw.trim())) {
        score += 15;
        reasons.push('currency prefix');
      }

      // Check positive keywords on current or previous line
      let matchedPositive = false;
      for (const kw of POSITIVE_TOTAL_KEYWORDS) {
        if (kw.pattern.test(line)) {
          score += kw.weight;
          reasons.push(kw.label);
          matchedPositive = true;
          break;
        }
      }
      if (!matchedPositive && prevLine) {
        for (const kw of POSITIVE_TOTAL_KEYWORDS) {
          if (kw.pattern.test(prevLine) && !prevLine.match(tokenRegex)) {
            score += Math.round(kw.weight * 0.85);
            reasons.push(`prev line ${kw.label}`);
            matchedPositive = true;
            break;
          }
        }
      }

      // Standalone prominent currency line (common in Livin', GoPay, DANA screenshots)
      if (/^[-]?(rp\.?|idr)\s*[\d.,]+(?:,-)?$/i.test(line.trim())) {
        score += 22;
        reasons.push('prominent standalone amount');
      }

      // Check negative keywords on current line (strong penalty)
      let penalized = false;
      for (const neg of NEGATIVE_LINE_KEYWORDS) {
        if (lowerLine.includes(neg)) {
          // Allow "total" to override only if not "subtotal"
          if (neg === 'subtotal' || neg === 'sub total' || neg === 'sub-total' || !/\b(grand\s*total|total\s*bayar|total\s*pembayaran)\b/i.test(line)) {
            score -= 60;
            reasons.push(`excluded context (${neg})`);
            penalized = true;
            break;
          }
        }
      }

      // Previous line mentions saldo/diskon/subtotal/admin and current line is bare amount
      if (!penalized && prevLine && !prevLine.match(tokenRegex)) {
        for (const neg of NEGATIVE_LINE_KEYWORDS) {
          if (lowerPrev.includes(neg)) {
            score -= 45;
            reasons.push(`prev line excluded (${neg})`);
            penalized = true;
            break;
          }
        }
      }

      if (isNegativePrefixed && (lowerLine.includes('diskon') || lowerLine.includes('promo') || lowerLine.includes('voucher') || lowerLine.includes('potongan'))) {
        score -= 50;
        reasons.push('negative discount amount');
      }

      // Penalize item quantity lines like "2 x 15.000"
      if (/\b\d+\s*[x×]\s*/i.test(line) && !matchedPositive) {
        score -= 25;
        reasons.push('line item unit price');
      }

      // Slight boost if near bottom of receipt (where totals usually appear) or near top of e-wallet receipt
      if (nextLine && /\b(tunai|cash|qris|kembali|change)\b/i.test(nextLine)) {
        score += 10;
        reasons.push('followed by payment tender');
      }

      if (score > 0) {
        candidates.push({
          amount,
          rawText: raw.trim(),
          line: line.trim(),
          score,
          reason: reasons.join(', ') || 'numeric amount',
        });
      }
    }
  }

  // Deduplicate by amount, keeping highest-scoring entry per amount
  const byAmount = new Map<number, OcrAmountCandidate>();
  for (const c of candidates) {
    const existing = byAmount.get(c.amount);
    if (!existing || c.score > existing.score) {
      byAmount.set(c.amount, c);
    }
  }

  return Array.from(byAmount.values()).sort((a, b) => b.score - a.score || b.amount - a.amount);
}

function extractDateAndTime(text: string): { date: string | null; time: string | null } {
  let date: string | null = null;
  let time: string | null = null;

  // Time: HH:MM(:SS)? with optional WIB/WITA/WIT
  const timeMatch = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?::[0-5]\d)?\s*(?:WIB|WITA|WIT)?\b/i);
  if (timeMatch) {
    const hh = timeMatch[1].padStart(2, '0');
    const mm = timeMatch[2].padStart(2, '0');
    // Avoid matching something like "12.000"
    const fullAfter = text.slice((timeMatch.index ?? 0) + timeMatch[0].length, (timeMatch.index ?? 0) + timeMatch[0].length + 2);
    if (!/^\d/.test(fullAfter)) {
      time = `${hh}:${mm}`;
    }
  }

  // Format 1: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    date = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // Format 2: DD Mon YYYY (e.g. "29 Des 2026", "29 December 2026")
  if (!date) {
    const namedMonthRegex = /\b(0?[1-9]|[12]\d|3[01])\s+([A-Za-z]{3,9})\s+(20\d{2})\b/g;
    let m: RegExpExecArray | null;
    while ((m = namedMonthRegex.exec(text)) !== null) {
      const monthNum = MONTH_MAP[m[2].toLowerCase()];
      if (monthNum) {
        date = `${m[3]}-${String(monthNum).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        break;
      }
    }
  }

  // Format 3: DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  if (!date) {
    const dmyMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])[/.-](0?[1-9]|1[0-2])[/.-](20\d{2})\b/);
    if (dmyMatch) {
      date = `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }
  }

  return { date, time };
}

function extractPaymentMethodHint(text: string): string | null {
  for (const hint of WALLET_HINTS) {
    if (hint.pattern.test(text)) {
      return hint.name;
    }
  }
  return null;
}

function extractReferenceNumber(lines: string[]): string | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inlineMatch = line.match(/(?:no\.?\s*ref(?:erensi)?|ref\s*id|id\s*transaksi|transaction\s*id|kode\s*ref)\s*[:#-]?\s*([A-Z0-9-]{6,32})/i);
    if (inlineMatch) {
      return inlineMatch[1].trim();
    }
    if (/(?:no\.?\s*ref(?:erensi)?|ref\s*id|id\s*transaksi|transaction\s*id)/i.test(line) && i + 1 < lines.length) {
      const nextToken = lines[i + 1].trim().match(/^([A-Z0-9-]{6,32})$/i);
      if (nextToken) {
        return nextToken[1].trim();
      }
    }
  }
  return null;
}

function extractMerchant(lines: string[]): string | null {
  // 1. Explicit merchant/penerima labels common in Livin', QRIS, GoPay, DANA, ShopeePay
  const labelRegex = /^(?:merchant|penerima|tujuan|kepada|nama\s*merchant|bayar\s*ke|ke\s*:|toko|outlet|paid\s*to)\b\s*[:\-]?\s*(.*)$/i;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(labelRegex);
    if (m) {
      const inlineVal = m[1].trim();
      if (inlineVal.length >= 2 && !/^(rp\.?|idr|\d+)/i.test(inlineVal)) {
        return cleanMerchantName(inlineVal);
      }
      if (i + 1 < lines.length) {
        const nextVal = lines[i + 1].trim();
        if (nextVal.length >= 2 && !MERCHANT_SKIP_PATTERNS.some((p) => p.test(nextVal))) {
          return cleanMerchantName(nextVal);
        }
      }
    }
  }

  // 2. Fallback: first clean header line on physical receipt (first 6 lines)
  const topLines = lines.slice(0, 6);
  for (const line of topLines) {
    const trimmed = line.trim();
    if (trimmed.length < 3 || trimmed.length > 50) continue;
    if (MERCHANT_SKIP_PATTERNS.some((p) => p.test(trimmed))) continue;
    if (!/[A-Za-z]{2,}/.test(trimmed)) continue;
    return cleanMerchantName(trimmed);
  }

  return null;
}

function cleanMerchantName(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)&.'\-]+$/g, '')
    .trim()
    .slice(0, 80);
}

export function parseReceiptText(rawText: string, ocrEngineConfidence?: number): OcrParseResult {
  const normalizedLines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const amountCandidates = extractAmountCandidates(normalizedLines);
  const bestCandidate = amountCandidates[0] ?? null;
  const secondCandidate = amountCandidates[1] ?? null;

  const warnings: string[] = [];

  let isAmountUncertain = false;
  if (!bestCandidate) {
    isAmountUncertain = true;
    warnings.push('Could not reliably detect the total amount. Please enter it manually.');
  } else if (
    secondCandidate &&
    Math.abs(bestCandidate.score - secondCandidate.score) <= 15 &&
    bestCandidate.amount !== secondCandidate.amount
  ) {
    isAmountUncertain = true;
    warnings.push('Multiple possible totals were found. Please confirm the right amount.');
  } else if (bestCandidate.score < 40) {
    isAmountUncertain = true;
    warnings.push('Total amount detection has low confidence. Please verify.');
  }

  const { date, time } = extractDateAndTime(rawText);
  const merchant = extractMerchant(normalizedLines);
  const paymentMethodHint = extractPaymentMethodHint(rawText);
  const referenceNumber = extractReferenceNumber(normalizedLines);

  if (!merchant) {
    warnings.push('Merchant name could not be extracted clearly.');
  }

  // Compute combined confidence score
  let heuristicScore = 25;
  if (bestCandidate && !isAmountUncertain) heuristicScore += 40;
  else if (bestCandidate) heuristicScore += 20;
  if (merchant) heuristicScore += 18;
  if (date) heuristicScore += 12;
  if (paymentMethodHint) heuristicScore += 5;

  const engineConf = typeof ocrEngineConfidence === 'number' ? Math.max(0, Math.min(100, ocrEngineConfidence)) : heuristicScore;
  const confidence = Math.round(heuristicScore * 0.65 + engineConf * 0.35);

  return {
    amount: bestCandidate?.amount ?? null,
    amountCandidates: amountCandidates.slice(0, 5),
    isAmountUncertain,
    merchant,
    date,
    time,
    paymentMethodHint,
    referenceNumber,
    confidence: Math.max(0, Math.min(100, confidence)),
    rawText,
    warnings,
  };
}
