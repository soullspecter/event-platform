import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';

import { DatabaseService } from '../../config/database.service';
import { decryptPii } from '../../common/crypto/encryption.util';
import { events, registrations, users } from '../../../drizzle/schema';
import type { AttendanceStatus } from '../registrations/registration.types';

@Injectable()
export class AttendanceService {
    constructor(private readonly database: DatabaseService) {}

    async getEvents() {
        return this.database.db
            .select({
                eventId: events.eventId,
                title: events.title,
                startDate: events.startDate,
                endDate: events.endDate,
                status: events.status,
            })
            .from(events)
            .orderBy(desc(events.startDate), desc(events.eventId));
    }

    async getEventParticipants(eventId: number) {
        const [event] = await this.database.db
            .select({
                eventId: events.eventId,
                title: events.title,
                startDate: events.startDate,
                endDate: events.endDate,
            })
            .from(events)
            .where(eq(events.eventId, eventId))
            .limit(1);

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено');
        }

        const rows = await this.database.db
            .select({
                registrationId: registrations.registrationId,
                userId: registrations.userId,
                eventId: registrations.eventId,
                registeredAt: registrations.registeredAt,
                attendanceStatus: registrations.attendanceStatus,
                attendanceMarkedAt: registrations.attendanceMarkedAt,
                attendanceMarkedBy: registrations.attendanceMarkedBy,
                firstName: users.firstName,
                lastName: users.lastName,
                middleName: users.middleName,
                email: users.email,
            })
            .from(registrations)
            .leftJoin(users, eq(users.userId, registrations.userId))
            .where(eq(registrations.eventId, eventId))
            .orderBy(asc(registrations.registeredAt), asc(registrations.registrationId));

        const participants = rows.map((item) => ({
            registrationId: item.registrationId,
            userId: item.userId,
            eventId: item.eventId,
            registeredAt: item.registeredAt,
            attendanceStatus: item.attendanceStatus,
            attendanceMarkedAt: item.attendanceMarkedAt,
            participant:
                item.firstName !== null && item.lastName !== null
                    ? {
                          userId: item.userId,
                          firstName: decryptPii(item.firstName),
                          lastName: decryptPii(item.lastName),
                          middleName: decryptPii(item.middleName),
                          email: decryptPii(item.email),
                      }
                    : null,
        }));

        return {
            event,
            total: participants.length,
            counts: {
                pending: participants.filter((item) => item.attendanceStatus === 'pending').length,
                present: participants.filter((item) => item.attendanceStatus === 'present').length,
                absent: participants.filter((item) => item.attendanceStatus === 'absent').length,
            },
            participants,
        };
    }

    async updateAttendance(registrationId: number, moderatorId: number, status: Exclude<AttendanceStatus, 'pending'>) {
        const [saved] = await this.database.db
            .update(registrations)
            .set({
                attendanceStatus: status,
                attendanceMarkedAt: new Date(),
                attendanceMarkedBy: moderatorId,
            })
            .where(eq(registrations.registrationId, registrationId))
            .returning({
                registrationId: registrations.registrationId,
                eventId: registrations.eventId,
                userId: registrations.userId,
                attendanceStatus: registrations.attendanceStatus,
                attendanceMarkedAt: registrations.attendanceMarkedAt,
                attendanceMarkedBy: registrations.attendanceMarkedBy,
            });

        if (!saved) {
            throw new NotFoundException('Регистрация не найдена');
        }

        return saved;
    }
}
