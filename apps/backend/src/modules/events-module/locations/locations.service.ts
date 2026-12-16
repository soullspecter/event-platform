import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../../config/database.service';
import { locationPlaces, locations } from '../../../../drizzle/schema';
import { SaveLocationDto } from './dto/save-location.dto';

@Injectable()
export class LocationsService {
    constructor(private readonly database: DatabaseService) {}

    async create(dto: SaveLocationDto) {
        const name = this.cleanText(dto.name);
        const address = this.cleanText(dto.address);

        this.validateLocation(name, address);

        return this.database.db.transaction(async (tx) => {
            await tx.execute(sql`SELECT pg_advisory_xact_lock(781234, 1)`);
            const existing = await this.findByContent(tx, { name, address });

            if (existing) {
                return existing;
            }

            const [created] = await tx.insert(locations).values({ name, address }).returning();

            if (!created) {
                throw new ConflictException('Не удалось создать физическое место');
            }

            return {
                ...created,
                places: [],
            };
        });
    }

    async findAll() {
        const rows = await this.database.db
            .select({
                location: locations,
                place: locationPlaces,
            })
            .from(locations)
            .leftJoin(locationPlaces, eq(locationPlaces.locationId, locations.locationId))
            .orderBy(sql`${locations.locationId} DESC`, locationPlaces.locationPlaceId);

        type LocationRow = (typeof rows)[number];

        const result = new Map<
            number,
            LocationRow['location'] & {
                places: NonNullable<LocationRow['place']>[];
            }
        >();

        for (const row of rows) {
            let location = result.get(row.location.locationId);

            if (!location) {
                location = {
                    ...row.location,
                    places: [],
                };

                result.set(row.location.locationId, location);
            }

            if (row.place) {
                location.places.push(row.place);
            }
        }

        return [...result.values()];
    }

    async findOne(locationId: number) {
        return this.findOneWithExecutor(this.database.db, locationId);
    }

    async update(locationId: number, dto: SaveLocationDto) {
        return this.database.db.transaction(async (tx) => {
            await this.findOneWithExecutor(tx, locationId);

            const values: Partial<typeof locations.$inferInsert> = {};

            if (dto.name !== undefined) {
                values.name = this.cleanText(dto.name);
            }

            if (dto.address !== undefined) {
                values.address = this.cleanText(dto.address);
            }

            const name = values.name === undefined ? undefined : values.name;

            const address = values.address === undefined ? undefined : values.address;

            if (name !== undefined || address !== undefined) {
                const [existing] = await tx
                    .select({
                        locationId: locations.locationId,
                    })
                    .from(locations)
                    .where(
                        sql`
                            LOWER(TRIM(COALESCE(${locations.name}, ''))) =
                                LOWER(TRIM(COALESCE(${name ?? null}, ${locations.name}, '')))
                            AND
                            LOWER(TRIM(COALESCE(${locations.address}, ''))) =
                                LOWER(TRIM(COALESCE(${address ?? null}, ${locations.address}, '')))
                            AND ${locations.locationId} <> ${locationId}
                        `,
                    )
                    .limit(1);

                if (existing) {
                    throw new ConflictException('Такая физическая локация уже существует');
                }
            }

            if (Object.keys(values).length > 0) {
                await tx.update(locations).set(values).where(eq(locations.locationId, locationId));
            }

            return this.findOneWithExecutor(tx, locationId);
        });
    }

    async remove(locationId: number) {
        try {
            await this.database.db.transaction(async (tx) => {
                await this.findOneWithExecutor(tx, locationId);

                await tx.delete(locationPlaces).where(eq(locationPlaces.locationId, locationId));

                await tx.delete(locations).where(eq(locations.locationId, locationId));
            });
        } catch (error: unknown) {
            if (this.getPostgresErrorCode(error) === '23503') {
                throw new ConflictException('Нельзя удалить локацию: она используется в мероприятиях');
            }

            throw error;
        }

        return {
            message: 'Физическое место и его площадки удалены',
        };
    }

    async findOrCreateDrizzle(
        executor: DrizzleExecutor,
        data: {
            name: string | null;
            address: string | null;
        },
    ) {
        await executor.execute(sql`SELECT pg_advisory_xact_lock(781234, 1)`);
        const [existing] = await executor
            .select()
            .from(locations)
            .where(
                sql`
                    LOWER(TRIM(COALESCE(${locations.name}, ''))) =
                        LOWER(TRIM(COALESCE(${data.name}, '')))
                    AND
                    LOWER(TRIM(COALESCE(${locations.address}, ''))) =
                        LOWER(TRIM(COALESCE(${data.address}, '')))
                `,
            )
            .limit(1);

        if (existing) {
            return existing;
        }

        const [created] = await executor.insert(locations).values(data).returning();

        if (!created) {
            throw new ConflictException('Не удалось создать физическое место');
        }

        return created;
    }

    private async findByContent(
        executor: DrizzleExecutor,
        data: {
            name: string | null;
            address: string | null;
        },
    ) {
        const [location] = await executor
            .select()
            .from(locations)
            .where(
                sql`
                    LOWER(TRIM(COALESCE(${locations.name}, ''))) =
                        LOWER(TRIM(COALESCE(${data.name}, '')))
                    AND
                    LOWER(TRIM(COALESCE(${locations.address}, ''))) =
                        LOWER(TRIM(COALESCE(${data.address}, '')))
                `,
            )
            .limit(1);

        if (!location) {
            return null;
        }

        const places = await executor.select().from(locationPlaces).where(eq(locationPlaces.locationId, location.locationId));

        return {
            ...location,
            places,
        };
    }

    private async findOneWithExecutor(executor: DrizzleExecutor, locationId: number) {
        const [location] = await executor.select().from(locations).where(eq(locations.locationId, locationId)).limit(1);

        if (!location) {
            throw new NotFoundException('Физическое место не найдено');
        }

        const places = await executor.select().from(locationPlaces).where(eq(locationPlaces.locationId, locationId));

        return {
            ...location,
            places,
        };
    }

    private validateLocation(name: string | null, address: string | null): void {
        if (!name && !address) {
            throw new BadRequestException('Заполните хотя бы одно поле: название или адрес');
        }
    }

    private cleanText(value: string | null | undefined): string | null {
        if (value == null) {
            return null;
        }

        const trimmed = value.trim();

        return trimmed.length > 0 ? trimmed : null;
    }

    private getPostgresErrorCode(error: unknown): string | undefined {
        if (typeof error !== 'object' || error === null || !('code' in error)) {
            return undefined;
        }

        return typeof error.code === 'string' ? error.code : undefined;
    }
}
