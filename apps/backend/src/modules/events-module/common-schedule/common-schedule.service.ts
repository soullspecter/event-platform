import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../../config/database.service';
import { commonScheduleItemNames, commonScheduleItems, events, locationPlaces, locations } from '../../../../drizzle/schema';
import { LocationPlacesService } from '../location-places/location-places.service';
import { CommonScheduleValidator } from './common-schedule.validator';
import { SaveCommonScheduleItemDto } from './dto/save-common-schedule-item.dto';
import { normalizeTime } from './utils/time.util';

type EventRecord = typeof events.$inferSelect;
type CommonScheduleRecord = typeof commonScheduleItems.$inferSelect;

@Injectable()
export class CommonScheduleService {
    constructor(
        private readonly database: DatabaseService,
        private readonly locationPlacesService: LocationPlacesService,
        private readonly validator: CommonScheduleValidator,
    ) {}

    async findAllByEvent(eventId: number, executor: DrizzleExecutor = this.database.db) {
        const rows = await executor
            .select({
                item: commonScheduleItems,
                locationPlace: locationPlaces,
                location: locations,
            })
            .from(commonScheduleItems)
            .leftJoin(locationPlaces, eq(locationPlaces.locationPlaceId, commonScheduleItems.locationPlaceId))
            .leftJoin(locations, eq(locations.locationId, locationPlaces.locationId))
            .where(eq(commonScheduleItems.eventId, eventId))
            .orderBy(asc(commonScheduleItems.itemDate), asc(commonScheduleItems.startTime), asc(commonScheduleItems.commonItemId));

        if (rows.length === 0) {
            return [];
        }

        const ids = rows.map((row) => row.item.commonItemId);

        const nameRows = await executor.select().from(commonScheduleItemNames).where(inArray(commonScheduleItemNames.commonItemId, ids)).orderBy(asc(commonScheduleItemNames.commonScheduleItemNameId));

        const namesByItem = this.groupNames(nameRows);

        return rows.map((row) => ({
            ...row.item,
            locationPlace: row.locationPlace
                ? {
                      ...row.locationPlace,
                      location: row.location,
                  }
                : null,
            names: namesByItem.get(row.item.commonItemId) ?? [],
        }));
    }

    async create(eventId: number, dto: SaveCommonScheduleItemDto) {
        return this.database.db.transaction(async (tx) => {
            const event = await this.findEvent(tx, eventId);

            const values = await this.buildValues(
                tx,
                event,
                {
                    eventId,
                    locationPlaceId: null,
                    itemDate: null,
                    startTime: null,
                    endTime: null,
                    commonItemId: 0,
                },
                dto,
            );

            const [created] = await tx
                .insert(commonScheduleItems)
                .values({
                    eventId,
                    ...values,
                })
                .returning();

            if (!created) {
                throw new BadRequestException('Не удалось создать пункт общего расписания');
            }

            if (dto.names !== undefined) {
                await this.replaceNames(tx, created.commonItemId, dto.names);
            }

            return this.findItemWithNames(tx, eventId, created.commonItemId);
        });
    }

    async update(eventId: number, commonItemId: number, dto: SaveCommonScheduleItemDto) {
        return this.database.db.transaction(async (tx) => {
            const event = await this.findEvent(tx, eventId);
            const item = await this.findItem(tx, eventId, commonItemId);

            const values = await this.buildValues(tx, event, item, dto);

            if (Object.keys(values).length > 0) {
                await tx
                    .update(commonScheduleItems)
                    .set(values)
                    .where(and(eq(commonScheduleItems.eventId, eventId), eq(commonScheduleItems.commonItemId, commonItemId)));
            }

            if (dto.names !== undefined) {
                await this.replaceNames(tx, commonItemId, dto.names);
            }

            return this.findItemWithNames(tx, eventId, commonItemId);
        });
    }

    /**
     * Replaces the complete common schedule for an event.
     * Must be called with the same Drizzle transaction used by EventsService.
     */
    async replaceForEvent(tx: DrizzleExecutor, event: EventRecord, dtos: SaveCommonScheduleItemDto[]): Promise<void> {
        const existing = await tx.select().from(commonScheduleItems).where(eq(commonScheduleItems.eventId, event.eventId));

        const existingById = new Map(existing.map((item) => [item.commonItemId, item]));

        const keptIds = new Set<number>();

        for (const dto of dtos) {
            let item: CommonScheduleRecord;

            if (dto.commonItemId != null) {
                const found = existingById.get(dto.commonItemId);

                if (!found) {
                    throw new BadRequestException(`Пункт общего расписания ${dto.commonItemId} не найден`);
                }

                if (keptIds.has(dto.commonItemId)) {
                    throw new BadRequestException(`Пункт общего расписания ${dto.commonItemId} передан дважды`);
                }

                item = found;
            } else {
                const [created] = await tx
                    .insert(commonScheduleItems)
                    .values({
                        eventId: event.eventId,
                    })
                    .returning();

                if (!created) {
                    throw new BadRequestException('Не удалось создать пункт общего расписания');
                }

                item = created;
            }

            const values = await this.buildValues(tx, event, item, dto);

            if (Object.keys(values).length > 0) {
                const [updated] = await tx.update(commonScheduleItems).set(values).where(eq(commonScheduleItems.commonItemId, item.commonItemId)).returning();

                if (updated) {
                    item = updated;
                }
            }

            if (dto.names !== undefined) {
                await this.replaceNames(tx, item.commonItemId, dto.names);
            }

            keptIds.add(item.commonItemId);
        }

        const removedIds = existing.filter((item) => !keptIds.has(item.commonItemId)).map((item) => item.commonItemId);

        if (removedIds.length > 0) {
            await tx.delete(commonScheduleItemNames).where(inArray(commonScheduleItemNames.commonItemId, removedIds));

            await tx.delete(commonScheduleItems).where(and(eq(commonScheduleItems.eventId, event.eventId), inArray(commonScheduleItems.commonItemId, removedIds)));
        }
    }

    async remove(eventId: number, commonItemId: number) {
        const deleted = await this.database.db
            .delete(commonScheduleItems)
            .where(and(eq(commonScheduleItems.eventId, eventId), eq(commonScheduleItems.commonItemId, commonItemId)))
            .returning({
                commonItemId: commonScheduleItems.commonItemId,
            });

        if (deleted.length === 0) {
            throw new NotFoundException('Пункт общего расписания не найден у этого мероприятия');
        }

        return {
            message: 'Пункт общего расписания удалён',
        };
    }

    private async buildValues(tx: DrizzleExecutor, event: EventRecord, item: CommonScheduleRecord, dto: SaveCommonScheduleItemDto): Promise<Partial<typeof commonScheduleItems.$inferInsert>> {
        const values: Partial<typeof commonScheduleItems.$inferInsert> = {};

        if (dto.itemDate !== undefined) {
            values.itemDate = dto.itemDate ?? null;
        }

        if (dto.startTime !== undefined) {
            values.startTime = dto.startTime ? normalizeTime(dto.startTime) : null;
        }

        if (dto.endTime !== undefined) {
            values.endTime = dto.endTime ? normalizeTime(dto.endTime) : null;
        }

        if (dto.location !== undefined) {
            values.locationPlaceId = await this.locationPlacesService.resolveIdDrizzleInTransaction(tx, dto);
        }

        const next = {
            itemDate: values.itemDate !== undefined ? values.itemDate : item.itemDate,
            startTime: values.startTime !== undefined ? values.startTime : item.startTime,
            endTime: values.endTime !== undefined ? values.endTime : item.endTime,
        };

        this.validator.validateSlot(event, next);

        return values;
    }

    private async replaceNames(tx: DrizzleExecutor, commonItemId: number, names?: string[] | null): Promise<void> {
        await tx.delete(commonScheduleItemNames).where(eq(commonScheduleItemNames.commonItemId, commonItemId));

        const cleanedNames = this.cleanNames(names);

        if (cleanedNames.length === 0) {
            return;
        }

        await tx.insert(commonScheduleItemNames).values(
            cleanedNames.map((name) => ({
                commonItemId,
                name,
            })),
        );
    }

    private async findItemWithNames(executor: DrizzleExecutor, eventId: number, commonItemId: number) {
        const rows = await executor
            .select({
                item: commonScheduleItems,
                locationPlace: locationPlaces,
                location: locations,
            })
            .from(commonScheduleItems)
            .leftJoin(locationPlaces, eq(locationPlaces.locationPlaceId, commonScheduleItems.locationPlaceId))
            .leftJoin(locations, eq(locations.locationId, locationPlaces.locationId))
            .where(and(eq(commonScheduleItems.eventId, eventId), eq(commonScheduleItems.commonItemId, commonItemId)))
            .limit(1);

        const row = rows[0];

        if (!row) {
            throw new NotFoundException('Пункт общего расписания не найден у этого мероприятия');
        }

        const names = await this.findNames(executor, commonItemId);

        return {
            ...row.item,
            locationPlace: row.locationPlace
                ? {
                      ...row.locationPlace,
                      location: row.location,
                  }
                : null,
            names,
        };
    }

    private async findNames(executor: DrizzleExecutor, commonItemId: number): Promise<string[]> {
        const rows = await executor
            .select({
                name: commonScheduleItemNames.name,
            })
            .from(commonScheduleItemNames)
            .where(eq(commonScheduleItemNames.commonItemId, commonItemId))
            .orderBy(asc(commonScheduleItemNames.commonScheduleItemNameId));

        return rows.map((row) => row.name);
    }

    private async findItem(executor: DrizzleExecutor, eventId: number, commonItemId: number): Promise<CommonScheduleRecord> {
        const [item] = await executor
            .select()
            .from(commonScheduleItems)
            .where(and(eq(commonScheduleItems.eventId, eventId), eq(commonScheduleItems.commonItemId, commonItemId)))
            .limit(1);

        if (!item) {
            throw new NotFoundException('Пункт общего расписания не найден у этого мероприятия');
        }

        return item;
    }

    private async findEvent(executor: DrizzleExecutor, eventId: number): Promise<EventRecord> {
        const [event] = await executor.select().from(events).where(eq(events.eventId, eventId)).limit(1);

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено');
        }

        return event;
    }

    private groupNames(rows: Array<typeof commonScheduleItemNames.$inferSelect>): Map<number, string[]> {
        const result = new Map<number, string[]>();

        for (const row of rows) {
            const names = result.get(row.commonItemId) ?? [];
            names.push(row.name);
            result.set(row.commonItemId, names);
        }

        return result;
    }

    private cleanNames(names?: string[] | null): string[] {
        if (!names) {
            return [];
        }

        return [
            ...new Set(
                names
                    .filter((name): name is string => typeof name === 'string')
                    .map((name) => name.trim())
                    .filter((name) => name.length > 0),
            ),
        ];
    }
}
