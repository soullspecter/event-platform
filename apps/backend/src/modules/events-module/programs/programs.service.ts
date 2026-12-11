import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../../config/database.service';
import { events, locationPlaces, locations, programSchedule, programSelections, programs, scheduleItemNames, scheduleItems } from '../../../../drizzle/schema';
import { LocationPlacesService } from '../location-places/location-places.service';
import { SaveProgramDto } from './dto/save-program.dto';

type EventRecord = typeof events.$inferSelect;

@Injectable()
export class ProgramsService {
    constructor(
        private readonly database: DatabaseService,
        private readonly locationPlacesService: LocationPlacesService,
    ) {}

    async create(eventId: number, dto: SaveProgramDto) {
        return this.database.db.transaction(async (tx) => {
            const event = await this.findEvent(tx, eventId);

            const [created] = await tx
                .insert(programs)
                .values({
                    eventId,
                    name: this.cleanText(dto.name),
                    description: this.cleanText(dto.description),
                })
                .returning();

            if (!created) {
                throw new BadRequestException('Не удалось создать программу');
            }

            if (dto.schedule !== undefined) {
                await this.replaceSchedule(tx, event, created.programId, dto.schedule);
            }

            return this.findOneWithExecutor(tx, created.programId);
        });
    }

    async findAllByEvent(eventId: number) {
        const rows = await this.database.db.select().from(programs).where(eq(programs.eventId, eventId)).orderBy(asc(programs.programId));

        return Promise.all(rows.map((row) => this.findOneWithExecutor(this.database.db, row.programId)));
    }

    async findOne(programId: number) {
        return this.findOneWithExecutor(this.database.db, programId);
    }

    async update(programId: number, dto: SaveProgramDto) {
        return this.database.db.transaction(async (tx) => {
            const [program] = await tx.select().from(programs).where(eq(programs.programId, programId)).limit(1);

            if (!program) {
                throw new NotFoundException('Программа не найдена');
            }

            const event = await this.findEvent(tx, program.eventId);

            const values: Partial<typeof programs.$inferInsert> = {};

            if (dto.name !== undefined) {
                values.name = this.cleanText(dto.name);
            }

            if (dto.description !== undefined) {
                values.description = this.cleanText(dto.description);
            }

            if (Object.keys(values).length > 0) {
                await tx.update(programs).set(values).where(eq(programs.programId, programId));
            }

            if (dto.schedule !== undefined) {
                await this.replaceSchedule(tx, event, programId, dto.schedule);
            }

            return this.findOneWithExecutor(tx, programId);
        });
    }

    async remove(programId: number) {
        return this.database.db.transaction(async (tx) => {
            const [program] = await tx.select().from(programs).where(eq(programs.programId, programId)).limit(1);

            if (!program) {
                throw new NotFoundException('Программа не найдена');
            }

            const links = await tx
                .select({
                    scheduleItemId: programSchedule.scheduleItemId,
                })
                .from(programSchedule)
                .where(eq(programSchedule.programId, programId));

            const slotIds = links.map((link) => link.scheduleItemId);

            await tx.delete(programSchedule).where(eq(programSchedule.programId, programId));

            await tx.delete(programs).where(eq(programs.programId, programId));

            await this.removeOrphanSlots(tx, slotIds);

            return {
                message: 'Программа удалена',
            };
        });
    }

    /**
     * Полная замена программ мероприятия.
     * Вызывается EventsService внутри общей транзакции.
     */
    async replaceForEvent(tx: DrizzleExecutor, event: EventRecord, dtos: SaveProgramDto[]): Promise<void> {
        const existing = await tx.select().from(programs).where(eq(programs.eventId, event.eventId));

        const existingById = new Map(existing.map((program) => [program.programId, program]));

        const keptIds = new Set<number>();

        for (const dto of dtos) {
            let programId: number;

            if (dto.programId != null) {
                const existingProgram = existingById.get(dto.programId);

                if (!existingProgram) {
                    throw new BadRequestException(`Программа ${dto.programId} не принадлежит мероприятию`);
                }

                if (keptIds.has(dto.programId)) {
                    throw new BadRequestException(`Программа ${dto.programId} передана дважды`);
                }

                programId = dto.programId;

                const values: Partial<typeof programs.$inferInsert> = {};

                if (dto.name !== undefined) {
                    values.name = this.cleanText(dto.name);
                }

                if (dto.description !== undefined) {
                    values.description = this.cleanText(dto.description);
                }

                if (Object.keys(values).length > 0) {
                    await tx
                        .update(programs)
                        .set(values)
                        .where(and(eq(programs.programId, programId), eq(programs.eventId, event.eventId)));
                }
            } else {
                const [created] = await tx
                    .insert(programs)
                    .values({
                        eventId: event.eventId,
                        name: this.cleanText(dto.name),
                        description: this.cleanText(dto.description),
                    })
                    .returning({
                        programId: programs.programId,
                    });

                if (!created) {
                    throw new BadRequestException('Не удалось создать программу');
                }

                programId = created.programId;
            }

            keptIds.add(programId);

            if (dto.schedule !== undefined) {
                await this.replaceSchedule(tx, event, programId, dto.schedule);
            }
        }

        const removedIds = existing.filter((program) => !keptIds.has(program.programId)).map((program) => program.programId);

        if (removedIds.length === 0) {
            return;
        }

        const oldLinks = await tx
            .select({
                scheduleItemId: programSchedule.scheduleItemId,
            })
            .from(programSchedule)
            .where(inArray(programSchedule.programId, removedIds));

        const oldSlotIds = oldLinks.map((link) => link.scheduleItemId);

        await tx.delete(programSchedule).where(inArray(programSchedule.programId, removedIds));

        await tx.delete(programs).where(and(eq(programs.eventId, event.eventId), inArray(programs.programId, removedIds)));

        await this.removeOrphanSlots(tx, oldSlotIds);
    }

    private async replaceSchedule(tx: DrizzleExecutor, event: EventRecord, programId: number, dtos: SaveProgramDto['schedule']): Promise<void> {
        const oldLinks = await tx
            .select({
                scheduleItemId: programSchedule.scheduleItemId,
            })
            .from(programSchedule)
            .where(eq(programSchedule.programId, programId));

        const oldIds = new Set(oldLinks.map((link) => link.scheduleItemId));

        const desiredIds = new Set<number>();

        for (const dto of dtos ?? []) {
            const locationPlaceId = await this.locationPlacesService.resolveIdDrizzleInTransaction(tx, dto);

            const itemDate = dto.itemDate ?? null;
            const startTime = dto.startTime ? this.normalizeTime(dto.startTime) : null;
            const endTime = dto.endTime ? this.normalizeTime(dto.endTime) : null;

            this.validateSlot(event, {
                itemDate,
                startTime,
                endTime,
            });

            const conditions = [
                itemDate === null ? isNull(scheduleItems.itemDate) : eq(scheduleItems.itemDate, itemDate),
                startTime === null ? isNull(scheduleItems.startTime) : eq(scheduleItems.startTime, startTime),
                endTime === null ? isNull(scheduleItems.endTime) : eq(scheduleItems.endTime, endTime),
                locationPlaceId === null ? isNull(scheduleItems.locationPlaceId) : eq(scheduleItems.locationPlaceId, locationPlaceId),
            ];

            const [linkedSlot] = await tx
                .select({
                    scheduleItemId: scheduleItems.scheduleItemId,
                })
                .from(scheduleItems)
                .innerJoin(programSchedule, eq(programSchedule.scheduleItemId, scheduleItems.scheduleItemId))
                .innerJoin(programs, eq(programs.programId, programSchedule.programId))
                .where(and(eq(programs.eventId, event.eventId), ...conditions))
                .orderBy(asc(scheduleItems.scheduleItemId))
                .limit(1);

            let scheduleItemId = linkedSlot?.scheduleItemId;

            if (scheduleItemId === undefined) {
                const [created] = await tx
                    .insert(scheduleItems)
                    .values({
                        itemDate,
                        startTime,
                        endTime,
                        locationPlaceId,
                    })
                    .returning({
                        scheduleItemId: scheduleItems.scheduleItemId,
                    });

                if (!created) {
                    throw new BadRequestException('Не удалось создать пункт расписания');
                }

                scheduleItemId = created.scheduleItemId;
            }

            if (desiredIds.has(scheduleItemId)) {
                continue;
            }

            desiredIds.add(scheduleItemId);

            if (!oldIds.has(scheduleItemId)) {
                await tx
                    .insert(programSchedule)
                    .values({
                        programId,
                        scheduleItemId,
                    })
                    .onConflictDoNothing();
            }

            await this.addScheduleNames(tx, scheduleItemId, dto.names);
        }

        const removedIds = [...oldIds].filter((id) => !desiredIds.has(id));

        if (removedIds.length === 0) {
            return;
        }

        await tx.delete(programSchedule).where(and(eq(programSchedule.programId, programId), inArray(programSchedule.scheduleItemId, removedIds)));

        await this.removeOrphanSlots(tx, removedIds);
    }

    private async findOneWithExecutor(executor: DrizzleExecutor, programId: number) {
        const [program] = await executor.select().from(programs).where(eq(programs.programId, programId)).limit(1);

        if (!program) {
            throw new NotFoundException('Программа не найдена');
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
            .innerJoin(scheduleItems, eq(scheduleItems.scheduleItemId, programSchedule.scheduleItemId))
            .leftJoin(locationPlaces, eq(locationPlaces.locationPlaceId, scheduleItems.locationPlaceId))
            .leftJoin(locations, eq(locations.locationId, locationPlaces.locationId))
            .where(eq(programSchedule.programId, programId))
            .orderBy(asc(scheduleItems.itemDate), asc(scheduleItems.startTime), asc(scheduleItems.scheduleItemId));

        return {
            ...program,
            programSchedules: rows.map((row) => ({
                programId: row.programId,
                scheduleItemId: row.scheduleItemId,
                scheduleItem: {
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
                },
            })),
        };
    }

    private async addScheduleNames(tx: DrizzleExecutor, scheduleItemId: number, names?: string[] | null): Promise<void> {
        const cleaned = this.cleanNames(names);

        if (cleaned.length === 0) {
            return;
        }

        const existing = await tx
            .select({
                name: scheduleItemNames.name,
            })
            .from(scheduleItemNames)
            .where(eq(scheduleItemNames.scheduleItemId, scheduleItemId));

        const existingNames = new Set(existing.map((row) => row.name));

        const newNames = cleaned.filter((name) => !existingNames.has(name));

        if (newNames.length > 0) {
            await tx.insert(scheduleItemNames).values(
                newNames.map((name) => ({
                    scheduleItemId,
                    name,
                })),
            );
        }
    }

    private async removeOrphanSlots(tx: DrizzleExecutor, ids: number[]): Promise<void> {
        if (ids.length === 0) {
            return;
        }

        const linked = await tx
            .select({
                scheduleItemId: programSchedule.scheduleItemId,
            })
            .from(programSchedule)
            .where(inArray(programSchedule.scheduleItemId, ids));

        const linkedIds = new Set(linked.map((row) => row.scheduleItemId));

        // Удаляем только активности, которые больше
        // не используются ни одной программой.
        const orphanIds = ids.filter((id) => !linkedIds.has(id));

        if (orphanIds.length === 0) {
            return;
        }

        // Сначала удаляем выборы именно этих активностей.
        await tx.delete(programSelections).where(inArray(programSelections.scheduleItemId, orphanIds));

        await tx.delete(scheduleItemNames).where(inArray(scheduleItemNames.scheduleItemId, orphanIds));

        await tx.delete(scheduleItems).where(inArray(scheduleItems.scheduleItemId, orphanIds));
    }

    private async findEvent(executor: DrizzleExecutor, eventId: number): Promise<EventRecord> {
        const [event] = await executor.select().from(events).where(eq(events.eventId, eventId)).limit(1);

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено');
        }

        return event;
    }

    private validateSlot(
        event: EventRecord,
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

    private cleanText(value: string | null | undefined): string | null {
        if (value == null) {
            return null;
        }

        const trimmed = value.trim();

        return trimmed.length > 0 ? trimmed : null;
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
