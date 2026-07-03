import { Weekday } from '@prisma/client';
import { weekdayFromDate } from './weekday.util';

describe('weekdayFromDate', () => {
  it('maps known UTC dates to the correct Dutch weekday', () => {
    // 2026-07-06 is a Monday, 2026-07-12 is a Sunday
    expect(weekdayFromDate(new Date('2026-07-06T10:00:00Z'))).toBe(Weekday.ma);
    expect(weekdayFromDate(new Date('2026-07-07T10:00:00Z'))).toBe(Weekday.di);
    expect(weekdayFromDate(new Date('2026-07-08T10:00:00Z'))).toBe(Weekday.wo);
    expect(weekdayFromDate(new Date('2026-07-09T10:00:00Z'))).toBe(Weekday.do);
    expect(weekdayFromDate(new Date('2026-07-10T10:00:00Z'))).toBe(Weekday.vr);
    expect(weekdayFromDate(new Date('2026-07-11T10:00:00Z'))).toBe(Weekday.za);
    expect(weekdayFromDate(new Date('2026-07-12T10:00:00Z'))).toBe(Weekday.zo);
  });
});
