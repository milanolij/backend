import { haversineDistanceKm } from './haversine.util';

describe('haversineDistanceKm', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineDistanceKm(51.05, 3.72, 51.05, 3.72)).toBeCloseTo(0, 5);
  });

  it('returns roughly the known distance between Gent and Brussel (~50km)', () => {
    // Gent: 51.0538, 3.7250 -- Brussel: 50.8503, 4.3517
    const distance = haversineDistanceKm(51.0538, 3.725, 50.8503, 4.3517);
    expect(distance).toBeGreaterThan(45);
    expect(distance).toBeLessThan(55);
  });

  it('returns roughly the known distance between Gent and Oostende (~60km)', () => {
    // Gent: 51.0538, 3.7250 -- Oostende: 51.2213, 2.9217
    const distance = haversineDistanceKm(51.0538, 3.725, 51.2213, 2.9217);
    expect(distance).toBeGreaterThan(55);
    expect(distance).toBeLessThan(65);
  });

  it('is symmetric', () => {
    const a = haversineDistanceKm(51.0538, 3.725, 50.8503, 4.3517);
    const b = haversineDistanceKm(50.8503, 4.3517, 51.0538, 3.725);
    expect(a).toBeCloseTo(b, 8);
  });
});
