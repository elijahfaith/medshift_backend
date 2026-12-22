import { Injectable, Logger } from '@nestjs/common';

export interface Coordinates {
  lat: number;
  lng: number;
}

/** Google Maps web services: addresses, place search and driving routes (GOOGLE_MAPS_API_KEY). */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  /** Calls a Google Maps web service. Returns null when it is off, down or finds nothing. */
  private async google(
    path: string,
    params: Record<string, string>,
  ): Promise<any> {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    if (!key) return null;
    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/${path}/json?${new URLSearchParams({ ...params, key })}`,
        { signal: AbortSignal.timeout(8_000) },
      );
      const body: any = await res.json();
      if (body.status === 'OK') return body;
      if (body.status !== 'ZERO_RESULTS') {
        this.logger.warn(
          `Google ${path} returned ${body.status} ${body.error_message ?? ''}`,
        );
      }
    } catch (e) {
      this.logger.error(`Google ${path} failed: ${(e as Error).message}`);
    }
    return null;
  }

  async geocode(address: string): Promise<Coordinates | null> {
    if (!address?.trim()) return null;
    const body = await this.google('geocode', {
      address,
      components: 'country:NG',
    });
    return body?.results[0]?.geometry.location ?? null;
  }

  async searchPlaces(input: string) {
    const body = await this.google('place/autocomplete', {
      input,
      components: 'country:ng',
    });
    return (body?.predictions ?? []).map((p: any) => ({
      id: p.place_id,
      description: p.description,
    }));
  }

  async placeLocation(placeId: string): Promise<Coordinates | null> {
    const body = await this.google('place/details', {
      place_id: placeId,
      fields: 'geometry',
    });
    return body?.result?.geometry?.location ?? null;
  }

  async route(from: Coordinates, to: Coordinates) {
    const body = await this.google('directions', {
      origin: `${from.lat},${from.lng}`,
      destination: `${to.lat},${to.lng}`,
    });
    const route = body?.routes?.[0];
    if (!route) return null;
    return {
      polyline: route.overview_polyline.points as string,
      distance: route.legs[0].distance.text as string,
      duration: route.legs[0].duration.text as string,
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
