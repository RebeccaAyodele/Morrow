import assert from "node:assert/strict";
import test from "node:test";
import {
  daysInMonth,
  getMonthWeeks,
  getWeekDays,
  parseIsoDate,
  shiftIsoDate,
  weekOfMonthFromDay,
} from "../src/utils/calendar.ts";

test("handles leap year vs non-leap year February accurately", () => {
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);

  const leapWeeks = getMonthWeeks(2024, 2);
  assert.equal(leapWeeks.length, 5);
  assert.equal(leapWeeks[4].rangeLabel, "Feb 29");

  const nonLeapWeeks = getMonthWeeks(2026, 2);
  assert.equal(nonLeapWeeks.length, 4);
  assert.equal(nonLeapWeeks[3].rangeLabel, "Feb 22–28");
});

test("maps day-of-month to week-of-month cleanly", () => {
  assert.equal(weekOfMonthFromDay(1), 1);
  assert.equal(weekOfMonthFromDay(7), 1);
  assert.equal(weekOfMonthFromDay(8), 2);
  assert.equal(weekOfMonthFromDay(28), 4);
  assert.equal(weekOfMonthFromDay(29), 5);
  assert.equal(weekOfMonthFromDay(31), 5);
});

test("shifts ISO dates cleanly across month, leap-day, and year boundaries", () => {
  assert.equal(shiftIsoDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftIsoDate("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftIsoDate("2024-02-28", 1), "2024-02-29");
  assert.equal(shiftIsoDate("2026-02-28", 1), "2026-03-01");
});

test("getWeekDays returns exact days for partial week 5 and parseIsoDate rejects invalid input", () => {
  const janWeek5 = getWeekDays(2026, 1, 5);
  assert.deepEqual(
    janWeek5.map((d) => d.isoDate),
    ["2026-01-29", "2026-01-30", "2026-01-31"],
  );
  assert.equal(parseIsoDate("not-a-date"), null);
});
