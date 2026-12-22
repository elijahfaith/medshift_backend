import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { Auth } from '../../auth/guards/auth.decorator';
import { GeocodingService } from './geocoding.service';

class PlaceSearchDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  q: string;
}

class RouteDto {
  @Type(() => Number)
  @IsLatitude()
  fromLat: number;

  @Type(() => Number)
  @IsLongitude()
  fromLng: number;

  @Type(() => Number)
  @IsLatitude()
  toLat: number;

  @Type(() => Number)
  @IsLongitude()
  toLng: number;
}

/** Google lookups for the app, so the web-service key never ships inside it. */
@Auth()
@Controller('geo')
export class GeoController {
  constructor(private readonly geo: GeocodingService) {}

  @Get('places')
  async places(@Query() { q }: PlaceSearchDto) {
    return { data: await this.geo.searchPlaces(q) };
  }

  @Get('places/:id')
  async place(@Param('id') id: string) {
    const location = await this.geo.placeLocation(id);
    if (!location) throw new NotFoundException('Place not found');
    return location;
  }

  @Get('route')
  async route(@Query() r: RouteDto) {
    const route = await this.geo.route(
      { lat: r.fromLat, lng: r.fromLng },
      { lat: r.toLat, lng: r.toLng },
    );
    if (!route) throw new NotFoundException('No route found');
    return route;
  }
}
