import { BrevetStatus, BrevetType } from '@prisma/client';
import { heeftGeldigBrevet, suggestBrevetType } from './brevet-vereiste.util';

describe('suggestBrevetType', () => {
  it('suggests basisredder for a shallow, small pool', () => {
    expect(suggestBrevetType({ max_diepte_m: 1.4, oppervlakte_m2: 200 })).toBe(
      BrevetType.basisredder,
    );
    expect(suggestBrevetType({ max_diepte_m: 1.0, oppervlakte_m2: 50 })).toBe(
      BrevetType.basisredder,
    );
  });

  it('suggests hoger_redder as soon as depth exceeds 1.40m', () => {
    expect(suggestBrevetType({ max_diepte_m: 1.41, oppervlakte_m2: 100 })).toBe(
      BrevetType.hoger_redder,
    );
  });

  it('suggests hoger_redder as soon as area exceeds 200m2', () => {
    expect(suggestBrevetType({ max_diepte_m: 1.0, oppervlakte_m2: 201 })).toBe(
      BrevetType.hoger_redder,
    );
  });

  it('handles Prisma Decimal-like values via toString()', () => {
    const decimalLike = { toString: () => '1.40' };
    expect(suggestBrevetType({ max_diepte_m: decimalLike, oppervlakte_m2: 150 })).toBe(
      BrevetType.basisredder,
    );
  });
});

describe('heeftGeldigBrevet', () => {
  const nu = new Date('2026-07-02T00:00:00Z');
  const toekomst = new Date('2027-01-01T00:00:00Z');
  const verleden = new Date('2025-01-01T00:00:00Z');

  it('accepts a verified, non-expired matching brevet', () => {
    const brevetten = [
      { status: BrevetStatus.geverifieerd, type: BrevetType.basisredder, vervaldatum: toekomst },
    ];
    expect(heeftGeldigBrevet(brevetten, BrevetType.basisredder, nu)).toBe(true);
  });

  it('lets a hoger_redder brevet satisfy a basisredder requirement', () => {
    const brevetten = [
      { status: BrevetStatus.geverifieerd, type: BrevetType.hoger_redder, vervaldatum: toekomst },
    ];
    expect(heeftGeldigBrevet(brevetten, BrevetType.basisredder, nu)).toBe(true);
  });

  it('does not let a basisredder brevet satisfy a hoger_redder requirement', () => {
    const brevetten = [
      { status: BrevetStatus.geverifieerd, type: BrevetType.basisredder, vervaldatum: toekomst },
    ];
    expect(heeftGeldigBrevet(brevetten, BrevetType.hoger_redder, nu)).toBe(false);
  });

  it('rejects a brevet that is still in_behandeling', () => {
    const brevetten = [
      { status: BrevetStatus.in_behandeling, type: BrevetType.hoger_redder, vervaldatum: toekomst },
    ];
    expect(heeftGeldigBrevet(brevetten, BrevetType.basisredder, nu)).toBe(false);
  });

  it('rejects an expired brevet even if stored status is still geverifieerd', () => {
    const brevetten = [
      { status: BrevetStatus.geverifieerd, type: BrevetType.hoger_redder, vervaldatum: verleden },
    ];
    expect(heeftGeldigBrevet(brevetten, BrevetType.basisredder, nu)).toBe(false);
  });

  it('rejects a rejected (afgekeurd) brevet', () => {
    const brevetten = [
      { status: BrevetStatus.afgekeurd, type: BrevetType.hoger_redder, vervaldatum: toekomst },
    ];
    expect(heeftGeldigBrevet(brevetten, BrevetType.basisredder, nu)).toBe(false);
  });

  it('returns false when the lifeguard has no brevetten at all', () => {
    expect(heeftGeldigBrevet([], BrevetType.basisredder, nu)).toBe(false);
  });
});
