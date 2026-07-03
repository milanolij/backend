import { Weekday } from '@prisma/client';

const WEEKDAY_BY_UTC_DAY: Record<number, Weekday> = {
  0: Weekday.zo,
  1: Weekday.ma,
  2: Weekday.di,
  3: Weekday.wo,
  4: Weekday.do,
  5: Weekday.vr,
  6: Weekday.za,
};

/**
 * Uses UTC day-of-week so results don't depend on the server's local timezone.
 * A shift starting shortly after local midnight in Belgium (UTC+1/+2) could in
 * rare edge cases resolve to the previous day — acceptable simplification for the MVP.
 */
export function weekdayFromDate(date: Date): Weekday {
  return WEEKDAY_BY_UTC_DAY[date.getUTCDay()];
}
