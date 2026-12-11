import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../../config/database.service';
import { events, locationPlaces, locations, programSchedule, programSelections, programs, scheduleItemNames, scheduleItems } from '../../../../drizzle/schema';
import { CommonScheduleService } from '../common-schedule/common-schedule.service';
import { LocationPlacesService } from '../location-places/location-places.service';
import { SaveScheduleItemDto } from './dto/save-schedule-item.dto';

type EventRecord = typeof events.$inferSelect;

@Injectable()
export class ScheduleService {
    constructor(
        private readonly database: DatabaseService,
        private readonly commonScheduleService: CommonScheduleService,
        private readonly locationPlacesService: LocationPlacesService,
    ) {}

    async findPublished(eventId: number) {
        const [event] = await this.database.db
            .select({ eventId: events.eventId })
            .from(events)
            .where(and(eq(events.eventId, eventId), eq(events.status, 'published')))
            .limit(1);

        if (!event) {
            throw new NotFoundException('Опубликованное мероприятие не найдено');
        }

        return this.buildSchedule(eventId);
    }

    async findMine(eventId: number) {
        await this.findEvent(this.database.db, eventId);
        return this.buildSchedule(eventId);
    }

    async update(eventId: number, scheduleItemId: number, dto: SaveScheduleItemDto) {
        return this.database.db.transaction(async (tx) => {
            const event = await this.findEvent(tx, eventId);
            const item = await this.findEventSlot(tx, eventId, scheduleItemId);

            const values: Partial<typeof scheduleItems.$inferInsert> = {};

            if (dto.itemDate !== undefined) {
                values.itemDate = dto.itemDate ?? null;
            }

            if (dto.startTime !== undefined) {
                values.startTime = dto.startTime ? this.normalizeTime(dto.startTime) : null;
            }

            if (dto.endTime !== undefined) {
                values.endTime = dto.endTime ? this.normalizeTime(dto.endTime) : null;
            }

            if (dto.location !== undefined) {
                values.locationPlaceId = await this.locationPlacesService.resolveIdDrizzleInTransaction(tx, dto);
            }

            this.validateSlot(event, {
                itemDate: values.itemDate !== undefined ? values.itemDate : item.itemDate,
                startTime: values.startTime !== undefined ? values.startTime : item.startTime,
                endTime: values.endTime !== undefined ? values.endTime : item.endTime,
            });

            if (Object.keys(values).length > 0) {
                await tx.update(scheduleItems).set(values).where(eq(scheduleItems.scheduleItemId, scheduleItemId));
            }

            if (dto.names !== undefined) {
                await this.replaceNames(tx, scheduleItemId, dto.names);
            }

            const [updated] = await tx.select().from(scheduleItems).where(eq(scheduleItems.scheduleItemId, scheduleItemId)).limit(1);

            if (!updated) {
                throw new NotFoundException('Пункт расписания не найден у этого мероприятия');
            }

            return {
                ...updated,
                names: await this.findNames(tx, scheduleItemId),
            };
        });
    }

    async remove(eventId: number, scheduleItemId: number) {
        await this.database.db.transaction(async (tx) => {
            await this.findEvent(tx, eventId);
            await this.findEventSlot(tx, eventId, scheduleItemId);

            const eventPrograms = await tx
                .select({
                    programId: programs.programId,
                })
                .from(programs)
                .where(eq(programs.eventId, eventId));

            const programIds = eventPrograms.map((program) => program.programId);

            if (programIds.length > 0) {
                await tx.delete(programSchedule).where(and(eq(programSchedule.scheduleItemId, scheduleItemId), inArray(programSchedule.programId, programIds)));
            }

            await this.removeOrphans(tx, [scheduleItemId]);
        });

        return {
            message: 'Пункт расписания удалён',
        };
    }

    async buildSchedule(eventId: number, executor: DrizzleExecutor = this.database.db) {
        const [eventPrograms, commonSchedule] = await Promise.all([this.findPrograms(executor, eventId), this.commonScheduleService.findAllByEvent(eventId, executor)]);

        const commonScheduleByDate: Record<string, typeof commonSchedule> = {};

        for (const item of commonSchedule) {
            const dateKey = item.itemDate ?? 'unknown';
            (commonScheduleByDate[dateKey] ??= []).push(item);
        }

        return {
            programs: eventPrograms,
            commonScheduleByDate,
        };
    }

    async findEventSlotIds(executor: DrizzleExecutor, eventId: number): Promise<number[]> {
        const rows = await executor
            .select({
                scheduleItemId: programSchedule.scheduleItemId,
            })
            .from(programSchedule)
            .innerJoin(programs, eq(programs.programId, programSchedule.programId))
            .where(eq(programs.eventId, eventId));

        return [...new Set(rows.map((row) => row.scheduleItemId))];
    }

    async removeOrphans(executor: DrizzleExecutor, scheduleItemIds: number[]): Promise<void> {
        if (scheduleItemIds.length === 0) {
            return;
        }

        const linked = await executor
            .select({
                scheduleItemId: programSchedule.scheduleItemId,
            })
            .from(programSchedule)
            .where(inArray(programSchedule.scheduleItemId, scheduleItemIds));

        const linkedIds = new Set(linked.map((row) => row.scheduleItemId));

        const orphanIds = scheduleItemIds.filter((id) => !linkedIds.has(id));

        if (orphanIds.length === 0) {
            return;
        }

        await executor.delete(programSelections).where(inArray(programSelections.scheduleItemId, orphanIds));

        await executor.delete(scheduleItemNames).where(inArray(scheduleItemNames.scheduleItemId, orphanIds));

        await executor.delete(scheduleItems).where(inArray(scheduleItems.scheduleItemId, orphanIds));
    }

    private async findPrograms(executor: DrizzleExecutor, eventId: number) {
        const eventPrograms = await executor.select().from(programs).where(eq(programs.eventId, eventId)).orderBy(asc(programs.programId));

        if (eventPrograms.length === 0) {
            return [];
        }

        const rows = await executor
            .select({
                programId: programSchedule.programId,
                scheduleItemId: scheduleItems.scheduleItemId,
                locationPlaceId: scheduleItems.locationPlaceId,
                itemDate: scheduleItems.itemDate,
                startTime: scheduleItems.startTime,
                endTime: scheduleItems.endTime,
                locationPlace: locationPlaces,
                location: locations,
            })
            .from(programSchedule)
            .innerJoin(programs, eq(programs.programId, programSchedule.programId))
            .innerJoin(scheduleItems, eq(scheduleItems.scheduleItemId, programSchedule.scheduleItemId))
            .leftJoin(locationPlaces, eq(locationPlaces.locationPlaceId, scheduleItems.locationPlaceId))
            .leftJoin(locations, eq(locations.locationId, locationPlaces.locationId))
            .where(eq(programs.eventId, eventId))
            .orderBy(asc(scheduleItems.itemDate), asc(scheduleItems.startTime), asc(scheduleItems.scheduleItemId));

        const ids = [...new Set(rows.map((row) => row.scheduleItemId))];

        const nameRows = ids.length > 0 ? await executor.select().from(scheduleItemNames).where(inArray(scheduleItemNames.scheduleItemId, ids)).orderBy(asc(scheduleItemNames.scheduleItemNameId)) : [];

        const namesBySlot = new Map<number, string[]>();

        for (const row of nameRows) {
            const names = namesBySlot.get(row.scheduleItemId) ?? [];

            names.push(row.name);
            namesBySlot.set(row.scheduleItemId, names);
        }

        type ScheduleRow = (typeof rows)[number];

        const schedulesByProgram = new Map<
            number,
            Array<{
                scheduleItemId: number;
                locationPlaceId: number | null;
                itemDate: string | null;
                startTime: string | null;
                endTime: string | null;
                locationPlace: {
                    locationPlaceId: number;
                    locationId: number;
                    place: string | null;
                    location: ScheduleRow['location'];
                } | null;
                names: string[];
            }>
        >();

        for (const row of rows) {
            const schedule = schedulesByProgram.get(row.programId) ?? [];

            schedule.push({
                scheduleItemId: row.scheduleItemId,
                locationPlaceId: row.locationPlaceId,
                itemDate: row.itemDate,
                startTime: row.startTime,
                endTime: row.endTime,
                locationPlace: row.locationPlace
                    ? {
                          ...row.locationPlace,
                          location: row.location,
                      }
                    : null,
                names: namesBySlot.get(row.scheduleItemId) ?? [],
            });

            schedulesByProgram.set(row.programId, schedule);
        }

        return eventPrograms.map((program) => ({
            ...program,
            schedule: schedulesByProgram.get(program.programId) ?? [],
        }));
    }

    private async findEvent(executor: DrizzleExecutor, eventId: number): Promise<EventRecord> {
        const [event] = await executor.select().from(events).where(eq(events.eventId, eventId)).limit(1);

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено');
        }

        return event;
    }

    private async findEventSlot(executor: DrizzleExecutor, eventId: number, scheduleItemId: number) {
        const [row] = await executor
            .select({
                item: scheduleItems,
            })
            .from(scheduleItems)
            .innerJoin(programSchedule, eq(programSchedule.scheduleItemId, scheduleItems.scheduleItemId))
            .innerJoin(programs, eq(programs.programId, programSchedule.programId))
            .where(and(eq(scheduleItems.scheduleItemId, scheduleItemId), eq(programs.eventId, eventId)))
            .limit(1);

        if (!row) {
            throw new NotFoundException('Пункт расписания не найден у этого мероприятия');
        }

        return row.item;
    }

    private async replaceNames(executor: DrizzleExecutor, scheduleItemId: number, names: string[] | null): Promise<void> {
        await executor.delete(scheduleItemNames).where(eq(scheduleItemNames.scheduleItemId, scheduleItemId));

        const cleaned = this.cleanNames(names);

        if (cleaned.length > 0) {
            await executor.insert(scheduleItemNames).values(
                cleaned.map((name) => ({
                    scheduleItemId,
                    name,
                })),
            );
        }
    }

    private async findNames(executor: DrizzleExecutor, scheduleItemId: number): Promise<string[]> {
        const rows = await executor
            .select({
                name: scheduleItemNames.name,
            })
            .from(scheduleItemNames)
            .where(eq(scheduleItemNames.scheduleItemId, scheduleItemId))
            .orderBy(asc(scheduleItemNames.scheduleItemNameId));

        return rows.map((row) => row.name);
    }

    private validateSlot(
        event: Pick<EventRecord, 'startDate' | 'endDate'>,
        slot: {
            itemDate: string | null;
            startTime: string | null;
            endTime: string | null;
        },
    ): void {
        if (slot.startTime && slot.endTime && this.timeToSeconds(slot.endTime) <= this.timeToSeconds(slot.startTime)) {
            throw new BadRequestException('Время окончания должно быть позже времени начала');
        }

        if (slot.itemDate && event.startDate && slot.itemDate < event.startDate) {
            throw new BadRequestException('Дата пункта расписания раньше даты начала мероприятия');
        }

        if (slot.itemDate && event.endDate && slot.itemDate > event.endDate) {
            throw new BadRequestException('Дата пункта расписания позже даты окончания мероприятия');
        }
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

    private normalizeTime(time: string): string {
        return time.length === 5 ? `${time}:00` : time;
    }

    private timeToSeconds(time: string): number {
        const [hours, minutes, seconds = '0'] = time.split(':');

        return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
    }
}
