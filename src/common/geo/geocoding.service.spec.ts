import { Logger } from '@nestjs/common';
import { GeocodingService } from './geocoding.service';

describe('GeocodingService', () => {
  const geo = new GeocodingService();
  let fetchMock: jest.SpyInstance;
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  beforeEach(() => {
    process.env.GOOGLE_MAPS_API_KEY = 'key';
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.GOOGLE_MAPS_API_KEY;
  });

  it('reads suggestions and locations from Places API (New)', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        suggestions: [
          { placePrediction: { placeId: 'p1', text: { text: 'Ikeja City Mall' } } },
        ],
      }),
    );
    expect(await geo.searchPlaces('ikeja')).toEqual([
      { id: 'p1', description: 'Ikeja City Mall' },
    ]);
    fetchMock.mockResolvedValueOnce(
      reply({ location: { latitude: 6.6, longitude: 3.3 } }),
    );
    expect(await geo.placeLocation('p1')).toEqual({ lat: 6.6, lng: 3.3 });
    expect(fetchMock.mock.calls[1][1].headers['X-Goog-FieldMask']).toBe('location');
  });

  it('still finds areas when Google refuses the request', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(reply({ error: { status: 'PERMISSION_DENIED' } }, 403)),
    );
    const [ikeja] = await geo.searchPlaces('Ikeja Lagos');
    expect(ikeja.description).toBe('Ikeja, Lagos');
    expect(await geo.placeLocation(ikeja.id)).toEqual({ lat: 6.6018, lng: 3.3515 });
    expect((await geo.searchPlaces('Lagos'))[0].description).toBe('Lagos, Lagos State');
    expect(await geo.searchPlaces('zzz')).toEqual([]);
  });

  it('describes a route', async () => {
    const point = { lat: 6.5, lng: 3.3 };
    fetchMock.mockResolvedValue(
      reply({
        routes: [
          { duration: '4500s', distanceMeters: 23400, polyline: { encodedPolyline: 'abc' } },
        ],
      }),
    );
    expect(await geo.route(point, point)).toEqual({
      polyline: 'abc',
      distance: '23.4 km',
      duration: '1 h 15 min',
    });
  });
});
