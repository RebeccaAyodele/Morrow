export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export interface MonthWeekInfo {
  week: number; // 1..5 within the month
  startDay: number;
  endDay: number;
  label: string;
  rangeLabel: string;
}

export interface WeekDayInfo {
  isoDate: string; // YYYY-MM-DD
  dayOfMonth: number;
  weekdayShort: string;
  weekdayLong: string;
  shortLabel: string; // e.g. "Thu, Jan 1"
  fullLabel: string; // e.g. "Thursday, January 1, 2026"
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseIsoDate(
  iso: string,
): { year: number; month: number; day: number } | null {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return { year: parts[0], month: parts[1], day: parts[2] };
}

export function weekOfMonthFromDay(day: number): number {
  return Math.ceil(day / 7);
}

export function getMonthWeeks(year: number, month: number): MonthWeekInfo[] {
  const totalDays = daysInMonth(year, month);
  const shortMonth = MONTH_SHORT[month - 1] ?? "";
  const weeks: MonthWeekInfo[] = [];

  for (let w = 1; w <= 5; w++) {
    const startDay = (w - 1) * 7 + 1;
    if (startDay > totalDays) break;
    const endDay = Math.min(w * 7, totalDays);
    weeks.push({
      week: w,
      startDay,
      endDay,
      label: `Week ${w}`,
      rangeLabel:
        startDay === endDay
          ? `${shortMonth} ${startDay}`
          : `${shortMonth} ${startDay}–${endDay}`,
    });
  }

  return weeks;
}

export function getWeekDays(
  year: number,
  month: number,
  week: number,
): WeekDayInfo[] {
  const totalDays = daysInMonth(year, month);
  const startDay = (week - 1) * 7 + 1;
  const endDay = Math.min(week * 7, totalDays);
  const shortMonth = MONTH_SHORT[month - 1] ?? "";
  const fullMonth = MONTH_NAMES[month - 1] ?? "";

  const days: WeekDayInfo[] = [];
  for (let d = startDay; d <= endDay; d++) {
    const dateObj = new Date(year, month - 1, d);
    const dow = dateObj.getDay();
    days.push({
      isoDate: toIsoDate(year, month, d),
      dayOfMonth: d,
      weekdayShort: WEEKDAY_SHORT[dow],
      weekdayLong: WEEKDAY_LONG[dow],
      shortLabel: `${WEEKDAY_SHORT[dow]}, ${shortMonth} ${d}`,
      fullLabel: `${WEEKDAY_LONG[dow]}, ${fullMonth} ${d}, ${year}`,
    });
  }
  return days;
}

export function formatIsoDateFriendly(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  const dateObj = new Date(parsed.year, parsed.month - 1, parsed.day);
  const dow = dateObj.getDay();
  const fullMonth = MONTH_NAMES[parsed.month - 1] ?? "";
  return `${WEEKDAY_LONG[dow]}, ${fullMonth} ${parsed.day}, ${parsed.year}`;
}

export function formatIsoDateShort(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  const dateObj = new Date(parsed.year, parsed.month - 1, parsed.day);
  const dow = dateObj.getDay();
  const shortMonth = MONTH_SHORT[parsed.month - 1] ?? "";
  return `${WEEKDAY_SHORT[dow]}, ${shortMonth} ${parsed.day}`;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  const dateObj = new Date(parsed.year, parsed.month - 1, parsed.day + deltaDays);
  return toIsoDate(
    dateObj.getFullYear(),
    dateObj.getMonth() + 1,
    dateObj.getDate(),
  );
}
