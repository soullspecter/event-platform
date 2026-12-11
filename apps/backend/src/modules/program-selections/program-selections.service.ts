import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import { DatabaseService } from '../../config/database.service';
import { locationPlaces, locations, programSchedule, programs, programSelections, registrations, scheduleItems } from '../../../drizzle/schema';

@Injectable()
export class ProgramSelectionsService {
    constructor(private readonly database: DatabaseService) {}

    async findMine(userId: number, eventId: number) {
        const registration = await this.getRegistration(userId, eventId);

        const rows = await this.database.db
            .select({
                scheduleItem: scheduleItems,
                locationPlace: locationPlaces,
                location: locations,
            })
            .from(programSelections)
            .innerJoin(scheduleItems, eq(scheduleItems.scheduleItemId, programSelections.scheduleItemId))
            .leftJoin(locationPlaces, eq(locationPlaces.locationPlaceId, scheduleItems.locationPlaceId))
            .leftJoin(locations, eq(locations.locationId, locationPlaces.locationId))
            .where(eq(programSelections.registrationId, registration.registrationId));

        return rows.map((row) => ({
            ...row.scheduleItem,
            locationPlace: row.locationPlace
                ? {
                      ...row.locationPlace,
                      location: row.location,
                  }
                : null,
            selected: true,
        }));
    }

    async select(userId: number, eventId: number, scheduleItemId: number) {
        const registration = await this.getRegistration(userId, eventId);

        await this.checkScheduleItem(eventId, scheduleItemId);

        const [selection] = await this.database.db
            .insert(programSelections)
            .values({
                registrationId: registration.registrationId,
                scheduleItemId,
            })
            .onConflictDoNothing()
            .returning({
                scheduleItemId: programSelections.scheduleItemId,
            });

        if (!selection) {
            throw new ConflictException('Пункт расписания уже выбран');
        }

        return {
            message: 'Пункт расписания выбран',
            scheduleItemId,
        };
    }

    async unselect(userId: number, eventId: number, scheduleItemId: number) {
        const registration = await this.getRegistration(userId, eventId);

        const deleted = await this.database.db
            .delete(programSelections)
            .where(and(eq(programSelections.registrationId, registration.registrationId), eq(programSelections.scheduleItemId, scheduleItemId)))
            .returning({
                scheduleItemId: programSelections.scheduleItemId,
            });

        if (deleted.length === 0) {
            throw new NotFoundException('Выбор пункта расписания не найден');
        }

        return {
            message: 'Выбор отменён',
            scheduleItemId,
        };
    }

    private async getRegistration(userId: number, eventId: number) {
        const [registration] = await this.database.db
            .select()
            .from(registrations)
            .where(and(eq(registrations.userId, userId), eq(registrations.eventId, eventId)))
            .limit(1);

        if (!registration) {
            throw new ConflictException('Для выбора пунктов необходимо зарегистрироваться на мероприятие');
        }

        return registration;
    }

    private async checkScheduleItem(eventId: number, scheduleItemId: number): Promise<void> {
        const [item] = await this.database.db
            .select({
                scheduleItemId: programSchedule.scheduleItemId,
            })
            .from(programSchedule)
            .innerJoin(programs, eq(programs.programId, programSchedule.programId))
            .where(and(eq(programSchedule.scheduleItemId, scheduleItemId), eq(programs.eventId, eventId)))
            .limit(1);

        if (!item) {
            throw new NotFoundException('Пункт расписания не найден у этого мероприятия');
        }
    }
}
