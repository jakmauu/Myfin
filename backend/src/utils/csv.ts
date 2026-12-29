/**
 * Escapes a value for RFC 4180 CSV and mitigates spreadsheet formula injection
 * (Excel / Google Sheets / LibreOffice) by prefixing dangerous leading characters with a single quote.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Formula injection protection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM for clean Excel opening with Indonesian/Unicode characters
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
