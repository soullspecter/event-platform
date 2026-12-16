import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../../config/database.service';

import { events, programs, programSchedule, scheduleItems } from '../../../../drizzle/schema';

import { ProgramsService } from '../programs/programs.service';
import { CommonScheduleService } from '../common-schedule/common-schedule.service';
import { ScheduleService } from '../schedule/schedule.service';

import { QuestionnairesService } from '../../questionnaires/questionnaires.service';
import { CertificatesService } from '../../certificates/certificates.service';

import { scheduledEventEnd } from '../../../common/utils/moderator-access.util';
import { SaveEventDto } from './dto/save-event.dto';

type EventRecord = typeof events.$inferSelect;

@Injectable()
export class EventsService {
    constructor(
        private readonly database: DatabaseService,
        private readonly programsService: ProgramsService,
        private readonly commonScheduleService: CommonScheduleService,
        private readonly scheduleService: ScheduleService,
        private readonly questionnairesService: QuestionnairesService,
        private readonly certificatesService: CertificatesService,
    ) {}

    async createDraft(_userId: number, dto: SaveEventDto) {
        return this.database.db.transaction(async (tx) => {
            this.validateEventDates(dto.startDate, dto.endDate);

            const [event] = await tx
                .insert(events)
                .values({
                    title: dto.title ?? null,
                    description: dto.description ?? null,
                    startDate: dto.startDate ?? null,
                    endDate: dto.endDate ?? null,
                    endsAt: null,
                    status: 'draft',
                })
                .returning();

            if (!event) {
                throw new BadRequestException('Не удалось создать мероприятие');
            }

            await this.replaceEventRelations(tx, event, dto);

            return this.buildEventDetails(tx, event.eventId);
        });
    }

    async updateEvent(eventId: number, dto: SaveEventDto) {
        return this.database.db.transaction(async (tx) => {
            const event = await this.findEvent(tx, eventId);

            const nextStart = dto.startDate !== undefined ? dto.startDate : event.startDate;

            const nextEnd = dto.endDate !== undefined ? dto.endDate : event.endDate;

            this.validateEventDates(nextStart, nextEnd);

            const values: Partial<typeof events.$inferInsert> = {};

            if (dto.title !== undefined) {
                values.title = dto.title ?? null;
            }

            if (dto.description !== undefined) {
                values.description = dto.description ?? null;
            }

            if (dto.startDate !== undefined) {
                values.startDate = dto.startDate ?? null;
            }

            if (dto.endDate !== undefined) {
                values.endDate = dto.endDate ?? null;
            }


            if (Object.keys(values).length > 0) {
                await tx.update(events).set(values).where(eq(events.eventId, eventId));
            }

            const updatedEvent = {
                ...event,
                ...values,
            };

            await this.replaceEventRelations(tx, updatedEvent, dto);

            return this.buildEventDetails(tx, eventId);
        });
    }

    async publish(eventId: number) {
        return this.database.db.transaction(async (tx) => {
            const event = await this.findEvent(tx, eventId);

            await this.validateForPublication(tx, event);

            if (event.status !== 'published') {
                await tx.update(events).set({ status: 'published' }).where(eq(events.eventId, eventId));
            }

            return this.buildEventDetails(tx, eventId);
        });
    }

    async findPublished(period?: string) {
        const rows = await this.database.db
            .select({
                eventId: events.eventId,
            })
            .from(events)
            .where(eq(events.status, 'published'))
            .orderBy(asc(events.startDate));

        const details = await this.mapDetails(rows.map((row) => row.eventId));
        if (period !== 'upcoming' && period !== 'history') return details;

        const now = Date.now();
        return details.filter((event) => {
            const end = event.endsAt
                ? new Date(event.endsAt).getTime()
                : event.endDate || event.startDate
                    ? new Date(`${event.endDate || event.startDate}T23:59:59.999+05:00`).getTime()
                    : null;
            const completed = end !== null && end < now;
            return period === 'history' ? completed : !completed;
        });
    }

    /**
     * Персонального created_by больше нет.
     * Все мероприятия доступны сотрудникам с правами управления.
     */
    async findMine() {
        const rows = await this.database.db
            .select({
                eventId: events.eventId,
            })
            .from(events)
            .orderBy(desc(events.eventId));

        return this.mapDetails(rows.map((row) => row.eventId));
    }

    async findDrafts() {
        const rows = await this.database.db
            .select({
                eventId: events.eventId,
            })
            .from(events)
            .where(eq(events.status, 'draft'))
            .orderBy(desc(events.eventId));

        return this.mapDetails(rows.map((row) => row.eventId));
    }

    async findForManagement(eventId: number) {
        return this.buildEventDetails(this.database.db, eventId);
    }

    async findPublishedById(eventId: number) {
        const [event] = await this.database.db
            .select({
                eventId: events.eventId,
            })
            .from(events)
            .where(and(eq(events.eventId, eventId), eq(events.status, 'published')))
            .limit(1);

        if (!event) {
            throw new NotFoundException('Опубликованное мероприятие не найдено');
        }

        return this.buildEventDetails(this.database.db, eventId);
    }

    async remove(eventId: number) {
        try {
            return await this.database.db.transaction(async (tx) => {
                await this.findEvent(tx, eventId);

                const slotIds = await this.scheduleService.findEventSlotIds(tx, eventId);

                const [deleted] = await tx.delete(events).where(eq(events.eventId, eventId)).returning({
                    eventId: events.eventId,
                });

                if (!deleted) {
                    throw new NotFoundException('Мероприятие не найдено');
                }

                await this.scheduleService.removeOrphans(tx, slotIds);

                return {
                    message: 'Мероприятие успешно удалено',
                };
            });
        } catch (error: unknown) {
            if (this.getPostgresErrorCode(error) === '23503') {
                throw new ConflictException('Нельзя удалить мероприятие: существуют связанные записи');
            }

            throw error;
        }
    }

    private async replaceEventRelations(tx: DrizzleExecutor, event: EventRecord, dto: SaveEventDto): Promise<void> {
        if (dto.programs !== undefined) {
            await this.programsService.replaceForEvent(tx, event, dto.programs);
        }

        if (dto.commonSchedule !== undefined) {
            await this.commonScheduleService.replaceForEvent(tx, event, dto.commonSchedule);
        }

        if (dto.questionnaires !== undefined) {
            await this.questionnairesService.replaceForEvent(tx, event.eventId, dto.questionnaires);
        }

        if (dto.certificates !== undefined) {
            await this.certificatesService.replaceForEvent(tx, event.eventId, dto.certificates);
        }
    }

    private async mapDetails(eventIds: number[]) {
        return Promise.all(eventIds.map((eventId) => this.buildEventDetails(this.database.db, eventId)));
    }

    private async buildEventDetails(executor: DrizzleExecutor, eventId: number) {
        const event = await this.findEvent(executor, eventId);

        const [schedule, questionnaires, certificateTemplates] = await Promise.all([
            this.scheduleService.buildSchedule(eventId, executor),
            this.questionnairesService.findForEvent(eventId, executor),
            this.certificatesService.findForEvent(eventId, executor),
        ]);

        return {
            eventId: event.eventId,
            title: event.title,
            description: event.description,
            startDate: event.startDate,
            endDate: event.endDate,
            endsAt: await this.findScheduledEnd(executor, eventId),
            status: event.status,
            programs: schedule.programs,
            commonScheduleByDate: schedule.commonScheduleByDate,
            questionnaires,
            certificateTemplates,
        };
    }

    private async findScheduledEnd(executor: DrizzleExecutor, eventId: number) {
        const [row] = await executor.select({ endsAt: sql<Date | null>`${scheduledEventEnd()}`.mapWith({ mapFromDriverValue: (value: unknown) => value == null ? null : new Date(String(value)) }) })
            .from(events).where(eq(events.eventId, eventId)).limit(1);
        return row?.endsAt ?? null;
    }

    private async findEvent(executor: DrizzleExecutor, eventId: number): Promise<EventRecord> {
        const [event] = await executor.select().from(events).where(eq(events.eventId, eventId)).limit(1);

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено');
        }

        return event;
    }

    private validateEventDates(startDate?: string | null, endDate?: string | null): void {
        if (startDate && endDate && endDate < startDate) {
            throw new BadRequestException('Дата окончания не может быть раньше даты начала');
        }
    }

    private async validateForPublication(executor: DrizzleExecutor, event: EventRecord): Promise<void> {
        if (!event.title?.trim()) {
            throw new BadRequestException('Укажите название');
        }

        if (!event.description?.trim()) {
            throw new BadRequestException('Укажите описание');
        }

        if (!event.startDate) {
            throw new BadRequestException('Укажите дату начала');
        }

        if (!event.endDate) {
            throw new BadRequestException('Укажите дату окончания');
        }

        this.validateEventDates(event.startDate, event.endDate);


        const eventPrograms = await executor.select().from(programs).where(eq(programs.eventId, event.eventId)).orderBy(asc(programs.programId));

        if (eventPrograms.length === 0) {
            throw new BadRequestException('Добавьте хотя бы одну программу');
        }

        const links = await executor
            .select({
                programId: programSchedule.programId,
                scheduleItemId: scheduleItems.scheduleItemId,
                itemDate: scheduleItems.itemDate,
                startTime: scheduleItems.startTime,
                endTime: scheduleItems.endTime,
            })
            .from(programSchedule)
            .innerJoin(programs, eq(programs.programId, programSchedule.programId))
            .innerJoin(scheduleItems, eq(scheduleItems.scheduleItemId, programSchedule.scheduleItemId))
            .where(eq(programs.eventId, event.eventId));

        const linksByProgram = new Map<number, typeof links>();

        for (const link of links) {
            const current = linksByProgram.get(link.programId) ?? [];

            current.push(link);
            linksByProgram.set(link.programId, current);
        }

        for (const program of eventPrograms) {
            if (!program.name?.trim()) {
                throw new BadRequestException('У каждой программы должно быть название');
            }

            const programLinks = linksByProgram.get(program.programId) ?? [];

            if (programLinks.length === 0) {
                throw new BadRequestException(`Программа "${program.name}" должна содержать хотя бы один пункт расписания`);
            }

            for (const item of programLinks) {
                if (!item.itemDate) {
                    throw new BadRequestException('Укажите дату каждого пункта расписания');
                }

                if (!item.startTime) {
                    throw new BadRequestException('Укажите время начала');
                }

                if (!item.endTime) {
                    throw new BadRequestException('Укажите время окончания');
                }

                if (this.timeToSeconds(item.endTime) <= this.timeToSeconds(item.startTime)) {
                    throw new BadRequestException('Время окончания должно быть позже времени начала');
                }

                if (item.itemDate < event.startDate || item.itemDate > event.endDate) {
                    throw new BadRequestException('Даты расписания должны входить в период мероприятия');
                }
            }
        }
    }

    private timeToSeconds(time: string): number {
        const [hours, minutes, seconds = '0'] = time.split(':');

        return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
    }

    private getPostgresErrorCode(error: unknown): string | undefined {
        let current: unknown = error;

        while (typeof current === 'object' && current !== null) {
            if ('code' in current && typeof current.code === 'string') {
                return current.code;
            }

            if (!('cause' in current)) {
                break;
            }

            current = current.cause;
        }

        return undefined;
    }
}
