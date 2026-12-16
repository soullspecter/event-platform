import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, exists } from 'drizzle-orm';

import { activeModeratorEvent } from '../../common/utils/moderator-access.util';
import { DatabaseService } from '../../config/database.service';
import { decryptPii } from '../../common/crypto/encryption.util';
import { events, registrations, users, eventModerators } from '../../../drizzle/schema';
import type { AuthUser } from '../auth/types/jwt-payload.type';
import type { AttendanceStatus } from '../registrations/registration.types';

@Injectable()
export class AttendanceService {
    constructor(private readonly database: DatabaseService) {}

    private eventAccess(user: AuthUser, eventId = events.eventId) {
        const published = eq(events.status, 'published');
        if (user.roles.includes('admin') || user.roles.includes('employee')) return published;
        return and(
            published,
            exists(
                this.database.db
                    .select({ id: eventModerators.eventId })
                    .from(eventModerators)
                    .where(and(eq(eventModerators.eventId, eventId), eq(eventModerators.userId, user.userId), activeModeratorEvent())),
            ),
        );
    }

    async getEvents(user: AuthUser) {
        return this.database.db
            .select({
                eventId: events.eventId,
                title: events.title,
                startDate: events.startDate,
                endDate: events.endDate,
                status: events.status,
            })
            .from(events)
            .where(this.eventAccess(user))
            .orderBy(desc(events.startDate), desc(events.eventId));
    }

    async getEventParticipants(eventId: number, user: AuthUser) {
        const [event] = await this.database.db
            .select({
                eventId: events.eventId,
                title: events.title,
                startDate: events.startDate,
                endDate: events.endDate,
            })
            .from(events)
            .where(and(eq(events.eventId, eventId), this.eventAccess(user)))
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
            })
            .from(registrations)
            .leftJoin(users, eq(users.userId, registrations.userId))
            .where(
                and(
                    eq(registrations.eventId, eventId),
                    exists(
                        this.database.db
                            .select({ id: events.eventId })
                            .from(events)
                            .where(and(eq(events.eventId, registrations.eventId), this.eventAccess(user))),
                    ),
                ),
            )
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

    async updateAttendance(registrationId: number, user: AuthUser, status: Exclude<AttendanceStatus, 'pending'>) {
        const [saved] = await this.database.db
            .update(registrations)
            .set({
                attendanceStatus: status,
                attendanceMarkedAt: new Date(),
                attendanceMarkedBy: user.userId,
            })
            .where(
                and(
                    eq(registrations.registrationId, registrationId),
                    exists(
                        this.database.db
                            .select({ id: events.eventId })
                            .from(events)
                            .where(and(eq(events.eventId, registrations.eventId), this.eventAccess(user))),
                    ),
                ),
            )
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
