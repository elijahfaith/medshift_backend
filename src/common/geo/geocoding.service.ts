import { Injectable, Logger } from '@nestjs/common';
import { areaLocation, searchAreas } from './nigerian-areas';

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Addresses, place search and driving routes from Google (GOOGLE_MAPS_API_KEY). Needs
 * Places API (New), Routes API and Geocoding API enabled, with billing on the project.
 * Place search falls back to a built-in list of Nigerian areas when Google is unavailable.
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  /** Returns null when Google is off, down or refuses, and logs its reason. */
  private async google(
    url: string,
    init: { fields?: string; body?: unknown } = {},
  ): Promise<any> {
    const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (!key) return null;
    const name = new URL(url).pathname;
    try {
      const res = await fetch(url, {
        method: init.body ? 'POST' : 'GET',
        headers: {
          'X-Goog-Api-Key': key,
          ...(init.fields && { 'X-Goog-FieldMask': init.fields }),
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(init.body ? { body: JSON.stringify(init.body) } : {}),
        signal: AbortSignal.timeout(8_000),
      });
      const body: any = await res.json();
      if (res.ok) return body;
      this.logger.warn(
        `Google ${name} returned ${body.error?.status ?? res.status} ${body.error?.message ?? ''}`,
      );
    } catch (e) {
      this.logger.error(`Google ${name} failed: ${(e as Error).message}`);
    }
    return null;
  }

  async geocode(address: string): Promise<Coordinates | null> {
    const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (!key || !address?.trim()) return null;
    // This service takes its key in the address, and reports refusals inside a 200 reply.
    const params = new URLSearchParams({
      address,
      components: 'country:NG',
      key,
    });
    const body = await this.google(
      `https://maps.googleapis.com/maps/api/geocode/json?${params}`,
    );
    if (body && !['OK', 'ZERO_RESULTS'].includes(body.status)) {
      this.logger.warn(
        `Google geocoding returned ${body.status} ${body.error_message ?? ''}`,
      );
    }
    return body?.results?.[0]?.geometry.location ?? null;
  }

  async searchPlaces(input: string) {
    const body = await this.google(
      'https://places.googleapis.com/v1/places:autocomplete',
      {
        fields:
          'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text',
        body: { input, includedRegionCodes: ['ng'] },
      },
    );
    const places = (body?.suggestions ?? [])
      .filter((s: any) => s.placePrediction)
      .map((s: any) => ({
        id: s.placePrediction.placeId,
        description: s.placePrediction.text.text,
      }));
    return places.length ? places : searchAreas(input);
  }

  async placeLocation(placeId: string): Promise<Coordinates | null> {
    if (placeId.startsWith('area:')) return areaLocation(placeId);
    const body = await this.google(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      { fields: 'location' },
    );
    return body?.location
      ? { lat: body.location.latitude, lng: body.location.longitude }
      : null;
  }

  async route(from: Coordinates, to: Coordinates) {
    const point = ({ lat, lng }: Coordinates) => ({
      location: { latLng: { latitude: lat, longitude: lng } },
    });
    const body = await this.google(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      {
        fields:
          'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
        body: {
          origin: point(from),
          destination: point(to),
          travelMode: 'DRIVE',
        },
      },
    );
    const route = body?.routes?.[0];
    if (!route) return null;
    const minutes = Math.max(1, Math.round(parseInt(route.duration, 10) / 60));
    const hours = Math.floor(minutes / 60);
    return {
      polyline: route.polyline.encodedPolyline as string,
      distance: `${((route.distanceMeters ?? 0) / 1000).toFixed(1)} km`,
      duration: hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`,
    };
  }
}

export function hasCoordinates(place?: { lat?: number; lng?: number } | null) {
  return Boolean(place && (place.lat || place.lng));
}

export function distanceInMeters(a: Coordinates, b: Coordinates): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
