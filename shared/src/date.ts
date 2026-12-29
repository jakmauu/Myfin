export const SUPPORTED_TIMEZONES = [
  { id: 'Asia/Jakarta', label: 'WIB — Asia/Jakarta (UTC+7)' },
  { id: 'Asia/Makassar', label: 'WITA — Asia/Makassar (UTC+8)' },
  { id: 'Asia/Jayapura', label: 'WIT — Asia/Jayapura (UTC+9)' },
  { id: 'Asia/Singapore', label: 'SGT — Asia/Singapore (UTC+8)' },
  { id: 'UTC', label: 'UTC' },
] as const;

export const DEFAULT_TIMEZONE = 'Asia/Jakarta';

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function getZonedParts(date: Date | string, timeZone = DEFAULT_TIMEZONE): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekdayShort: string;
} {
  const d = typeof date === 'string' ? new Date(date) : date;
  const tz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour === '24' ? '0' : map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
    weekdayShort: map.weekday ?? '',
  };
}

export function getDateKeyInTz(date: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  const p = getZonedParts(date, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function getPeriodInTz(date: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  const p = getZonedParts(date, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}`;
}

export function getPreviousPeriod(period: string): string {
  const [yStr, mStr] = period.split('-');
  let y = Number(yStr);
  let m = Number(mStr) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function getNextPeriod(period: string): string {
  const [yStr, mStr] = period.split('-');
  let y = Number(yStr);
  let m = Number(mStr) + 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function formatPeriodLabel(period: string): string {
  const [yStr, mStr] = period.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 15));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export function formatShortDateInTz(date: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const tz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: tz,
  }).format(d);
}

export function formatDateTimeInTz(date: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const tz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: tz,
  }).format(d);
}

export function formatGroupHeader(
  dateKey: string,
  todayKey: string,
  yesterdayKey: string
): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dayMonth = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
    .format(utc)
    .toUpperCase();

  if (dateKey === todayKey) return `TODAY — ${dayMonth}`;
  if (dateKey === yesterdayKey) return `YESTERDAY — ${dayMonth}`;

  const withYear = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(utc)
    .toUpperCase();
  return withYear;
}

/**
 * Computes timezone offset in minutes (e.g. Asia/Jakarta -> +420, Asia/Makassar -> +480)
 * at a given UTC timestamp.
 */
export function getTimeZoneOffsetMinutes(date: Date, timeZone = DEFAULT_TIMEZONE): number {
  const p = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60_000);
}

/**
 * Converts a local date+time in the given IANA timezone (YYYY-MM-DD, HH:mm) to an ISO UTC string.
 */
export function zonedDateTimeToUtcIso(
  dateStr: string,
  timeStr = '12:00',
  timeZone = DEFAULT_TIMEZONE
): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const approxUtc = new Date(Date.UTC(y, m - 1, d, hh || 0, mm || 0, 0));
  const offsetMin = getTimeZoneOffsetMinutes(approxUtc, timeZone);
  return new Date(approxUtc.getTime() - offsetMin * 60_000).toISOString();
}

/**
 * Converts an ISO string to YYYY-MM-DD and HH:mm in the target timezone for HTML inputs.
 */
export function utcIsoToZonedInputs(
  iso: string,
  timeZone = DEFAULT_TIMEZONE
): { date: string; time: string } {
  const p = getZonedParts(iso, timeZone);
  return {
    date: `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`,
    time: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
  };
}

/**
 * Returns start and end ISO UTC timestamps (inclusive start, exclusive end) for a YYYY-MM period in a timezone.
 */
export function getPeriodUtcRange(
  period: string,
  timeZone = DEFAULT_TIMEZONE
): { startIso: string; endIso: string } {
  const next = getNextPeriod(period);
  return {
    startIso: zonedDateTimeToUtcIso(`${period}-01`, '00:00', timeZone),
    endIso: zonedDateTimeToUtcIso(`${next}-01`, '00:00', timeZone),
  };
}

/**
 * Returns start and end ISO UTC timestamps for a YYYY-MM-DD date range (inclusive of both dates) in a timezone.
 */
export function getDateRangeUtc(
  startDate: string,
  endDate: string,
  timeZone = DEFAULT_TIMEZONE
): { startIso: string; endIso: string } {
  const [ey, em, ed] = endDate.split('-').map(Number);
  const nextDayUtc = new Date(Date.UTC(ey, em - 1, ed + 1, 12, 0, 0));
  const nextDateStr = `${nextDayUtc.getUTCFullYear()}-${String(nextDayUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDayUtc.getUTCDate()).padStart(2, '0')}`;
  return {
    startIso: zonedDateTimeToUtcIso(startDate, '00:00', timeZone),
    endIso: zonedDateTimeToUtcIso(nextDateStr, '00:00', timeZone),
  };
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(utc.getUTCDate()).padStart(2, '0')}`;
}
