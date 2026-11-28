// Asia/Kolkata is fixed at UTC+05:30 with no daylight saving time.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns { start, end } UTC Date bounds for the IST calendar day containing `now`.
 */
export function istDayRange(now = new Date()) {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const startIstAsUtc = Date.UTC(
    istShifted.getUTCFullYear(),
    istShifted.getUTCMonth(),
    istShifted.getUTCDate(),
    0,
    0,
    0,
    0
  );
  const start = new Date(startIstAsUtc - IST_OFFSET_MS);
  const end = new Date(start.getTime() + DAY_MS);
  return { start, end };
}

/**
 * Returns { start, end } UTC Date bounds for the IST calendar month containing `now`.
 */
export function istMonthRange(now = new Date()) {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = istShifted.getUTCMonth();

  const startIstAsUtc = Date.UTC(year, month, 1, 0, 0, 0, 0);
  const endIstAsUtc = Date.UTC(year, month + 1, 1, 0, 0, 0, 0);

  return {
    start: new Date(startIstAsUtc - IST_OFFSET_MS),
    end: new Date(endIstAsUtc - IST_OFFSET_MS),
  };
}

/**
 * Returns today's IST calendar date as 'YYYY-MM-DD'.
 */
export function todayIstDateString(now = new Date()) {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const y = istShifted.getUTCFullYear();
  const m = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istShifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
