/**
 * Formats an integer Indonesian Rupiah value into clean Indonesian formatting.
 * Examples:
 *  25000 -> "Rp25.000"
 *  125500 -> "Rp125.500"
 *  -28000 -> "-Rp28.000"
 */
export function formatIDR(
  amount: number,
  options?: { signed?: boolean; compact?: boolean }
): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(safeAmount);
  const sign =
    safeAmount < 0 ? '-' : options?.signed && safeAmount > 0 ? '+' : '';

  if (options?.compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}M`;
    }
    if (abs >= 1_000_000) {
      return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}jt`;
    }
    if (abs >= 1_000) {
      return `${sign}Rp${Math.round(abs / 1_000)}rb`;
    }
  }

  const formattedDigits = abs
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return `${sign}Rp${formattedDigits}`;
}

/**
 * Formats digits with Indonesian dot grouping for live input display (e.g. "25000" -> "25.000").
 */
export function formatNumberGrouped(value: number | string): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  const normalized = digits.replace(/^0+(?=\d)/, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Parses a formatted Indonesian amount string into a positive integer, or null if invalid.
 */
export function parseIDRInput(raw: string): number | null {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}
