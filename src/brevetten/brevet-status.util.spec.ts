import { BrevetStatus } from '@prisma/client';
import { computeWeergaveStatus } from './brevet-status.util';

describe('computeWeergaveStatus', () => {
  const now = new Date('2026-07-02T00:00:00Z');

  const daysFromNow = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  it('returns afgekeurd when the brevet was rejected, regardless of vervaldatum', () => {
    expect(computeWeergaveStatus(BrevetStatus.afgekeurd, daysFromNow(365), now)).toBe('afgekeurd');
  });

  it('returns in_behandeling while pending verification', () => {
    expect(computeWeergaveStatus(BrevetStatus.in_behandeling, daysFromNow(365), now)).toBe(
      'in_behandeling',
    );
  });

  it('returns verlopen when the vervaldatum has passed even if stored status is still geverifieerd', () => {
    expect(computeWeergaveStatus(BrevetStatus.geverifieerd, daysFromNow(-1), now)).toBe('verlopen');
  });

  it('returns bijna_verlopen when verified and within 60 days of expiry', () => {
    expect(computeWeergaveStatus(BrevetStatus.geverifieerd, daysFromNow(60), now)).toBe(
      'bijna_verlopen',
    );
    expect(computeWeergaveStatus(BrevetStatus.geverifieerd, daysFromNow(1), now)).toBe(
      'bijna_verlopen',
    );
  });

  it('returns geldig when verified and more than 60 days from expiry', () => {
    expect(computeWeergaveStatus(BrevetStatus.geverifieerd, daysFromNow(61), now)).toBe('geldig');
  });

  it('returns verlopen for the explicit verlopen status', () => {
    expect(computeWeergaveStatus(BrevetStatus.verlopen, daysFromNow(365), now)).toBe('verlopen');
  });
});
