import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../../config/database.service';
import { locationPlaces } from '../../../../drizzle/schema';
import { LocationsService } from '../locations/locations.service';
import type { SaveLocationPlaceDto } from './dto/save-location-place.dto';

export interface LocationSource {
    location?: SaveLocationPlaceDto | null;
}

@Injectable()
export class LocationPlacesService {
    constructor(
        private readonly database: DatabaseService,
        private readonly locationsService: LocationsService,
    ) {}

    async resolveIdDrizzle(source: LocationSource): Promise<number | null> {
        return this.database.db.transaction((tx) => this.resolveIdDrizzleInTransaction(tx, source));
    }

    async resolveIdDrizzleInTransaction(tx: DrizzleExecutor, source: LocationSource): Promise<number | null> {
        const place = source.location;

        if (!place) {
            return null;
        }

        if (place.locationPlaceId != null) {
            const [existing] = await tx
                .select({
                    locationPlaceId: locationPlaces.locationPlaceId,
                })
                .from(locationPlaces)
                .where(eq(locationPlaces.locationPlaceId, place.locationPlaceId))
                .limit(1);

            if (!existing) {
                throw new NotFoundException('Площадка не найдена');
            }

            return existing.locationPlaceId;
        }

        const name = this.cleanText(place.name);
        const address = this.cleanText(place.address);
        const placeName = this.cleanText(place.place);

        if (!name && !address && !placeName) {
            return null;
        }

        if (!name && !address) {
            throw new BadRequestException('Укажите название или адрес места');
        }

        const location = await this.locationsService.findOrCreateDrizzle(tx, {
            name,
            address,
        });

        const placeCondition = sql`LOWER(TRIM(COALESCE(${locationPlaces.place}, ''))) = LOWER(TRIM(COALESCE(${placeName}, '')))`;

        const [existingPlace] = await tx
            .select({
                locationPlaceId: locationPlaces.locationPlaceId,
            })
            .from(locationPlaces)
            .where(and(eq(locationPlaces.locationId, location.locationId), placeCondition))
            .limit(1);

        if (existingPlace) {
            return existingPlace.locationPlaceId;
        }

        const [createdPlace] = await tx
            .insert(locationPlaces)
            .values({
                locationId: location.locationId,
                place: placeName,
            })
            .returning({
                locationPlaceId: locationPlaces.locationPlaceId,
            });

        if (!createdPlace) {
            throw new BadRequestException('Не удалось создать площадку');
        }

        return createdPlace.locationPlaceId;
    }

    private cleanText(value: string | null | undefined): string | null {
        if (value == null) {
            return null;
        }

        const trimmed = value.trim();

        return trimmed.length > 0 ? trimmed : null;
    }
}
