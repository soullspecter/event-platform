import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';

import { DatabaseService } from '../../config/database.service';
import { events, registrations } from '../../../drizzle/schema';

@Injectable()
export class RegistrationsService {
    constructor(private readonly database: DatabaseService) {}

    async register(userId: number, eventId: number) {
        const [event] = await this.database.db
            .select({
                eventId: events.eventId,
                status: events.status,
            })
            .from(events)
            .where(eq(events.eventId, eventId))
            .limit(1);

        if (!event) {
            throw new NotFoundException('Event not found');
        }

        if (event.status !== 'published') {
            throw new ConflictException('Registration is closed');
        }

        try {
            const [registration] = await this.database.db.insert(registrations).values({ userId, eventId }).returning();

            if (!registration) {
                throw new ConflictException('Already registered');
            }

            return registration;
        } catch (error: unknown) {
            const code = this.getPostgresErrorCode(error);

            if (code === '23505') {
                throw new ConflictException('Already registered');
            }

            if (code === '23503') {
                throw new ConflictException('Invalid user or event');
            }

            throw error;
        }
    }

    async unregister(userId: number, eventId: number): Promise<void> {
        const deleted = await this.database.db
            .delete(registrations)
            .where(and(eq(registrations.userId, userId), eq(registrations.eventId, eventId)))
            .returning({
                registrationId: registrations.registrationId,
            });

        if (deleted.length === 0) {
            throw new NotFoundException('Not registered');
        }
    }

    async isRegistered(userId: number, eventId: number): Promise<boolean> {
        const [registration] = await this.database.db
            .select({
                registrationId: registrations.registrationId,
            })
            .from(registrations)
            .where(and(eq(registrations.userId, userId), eq(registrations.eventId, eventId)))
            .limit(1);

        return Boolean(registration);
    }

    private getPostgresErrorCode(error: unknown): string | undefined {
        if (typeof error !== 'object' || error === null || !('code' in error)) {
            return undefined;
        }

        const code = error.code;

        return typeof code === 'string' ? code : undefined;
    }
}
