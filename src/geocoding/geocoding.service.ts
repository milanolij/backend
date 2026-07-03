import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
}

interface NominatimResult {
  lat: string;
  lon: string;
}

@Injectable()
export class GeocodingService {
  constructor(private readonly configService: ConfigService) {}

  async geocode(query: string): Promise<GeocodeResult> {
    const baseUrl = this.configService.get<string>('NOMINATIM_BASE_URL');
    const contactEmail = this.configService.get<string>('NOMINATIM_CONTACT_EMAIL');
    const url = new URL('/search', baseUrl);
    url.searchParams.set('q', query);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');
    url.searchParams.set('countrycodes', 'be');

    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent': `Reddersnet/1.0 (${contactEmail})`,
        },
      });
    } catch {
      throw new BadRequestException('Kon het adres niet vinden, controleer de invoer');
    }

    if (!response.ok) {
      throw new BadRequestException('Kon het adres niet vinden, controleer de invoer');
    }

    const results = (await response.json()) as NominatimResult[];
    if (!results || results.length === 0) {
      throw new BadRequestException('Kon het adres niet vinden, controleer de invoer');
    }

    return {
      latitude: parseFloat(results[0].lat),
      longitude: parseFloat(results[0].lon),
    };
  }
}
