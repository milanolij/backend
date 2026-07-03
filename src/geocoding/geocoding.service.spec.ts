import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeocodingService } from './geocoding.service';

describe('GeocodingService', () => {
  let configService: ConfigService;
  let service: GeocodingService;
  const originalFetch = global.fetch;

  beforeEach(() => {
    configService = {
      get: (key: string) =>
        ({
          NOMINATIM_BASE_URL: 'https://nominatim.openstreetmap.org',
          NOMINATIM_CONTACT_EMAIL: 'test@example.com',
        })[key],
    } as ConfigService;
    service = new GeocodingService(configService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('returns latitude/longitude on a successful lookup', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ lat: '51.0500000', lon: '3.7166700' }],
    }) as unknown as typeof fetch;

    const result = await service.geocode('Gent');

    expect(result).toEqual({ latitude: 51.05, longitude: 3.71667 });
    const calledUrl = (global.fetch as jest.Mock).mock.calls[0][0] as URL;
    expect(calledUrl.toString()).toContain('countrycodes=be');
    const options = (global.fetch as jest.Mock).mock.calls[0][1];
    expect(options.headers['User-Agent']).toContain('test@example.com');
  });

  it('throws a clear BadRequestException when no results are found', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    }) as unknown as typeof fetch;

    await expect(service.geocode('Onbestaande straat 999999')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('throws a clear BadRequestException on network failure', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error('network down')) as unknown as typeof fetch;

    await expect(service.geocode('Gent')).rejects.toBeInstanceOf(BadRequestException);
  });
});
