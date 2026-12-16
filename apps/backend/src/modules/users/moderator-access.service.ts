import { Injectable, ConflictException, NotFoundException, InternalServerErrorException, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { and, eq, asc, notExists, sql } from 'drizzle-orm';
import { DatabaseService, DrizzleExecutor } from '../../config/database.service';
import { users, roles, events, eventModerators } from '../../../drizzle/schema';
import { activeModeratorEvent, availableModeratorEvent, scheduledEventEnd } from '../../common/utils/moderator-access.util';

@Injectable()
export class ModeratorAccessService implements OnModuleInit, OnModuleDestroy {
    private timer?: ReturnType<typeof setInterval>;
    private running = false;
    private readonly logger = new Logger(ModeratorAccessService.name);
    constructor(private readonly database: DatabaseService) {}
    onModuleInit() {
        void this.sweep();
        this.timer = setInterval(() => void this.sweep(), 60_000);
    }
    onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
    private async sweep() {
        if (this.running) return;
        this.running = true;
        try { await this.reconcileAll(); }
        catch (error) { this.logger.error('Ошибка актуализации полномочий', error instanceof Error ? error.stack : String(error)); }
        finally { this.running = false; }
    }
    private async role(tx: DrizzleExecutor, name: 'user' | 'moderator') {
        const [role] = await tx.select().from(roles).where(eq(roles.roleName, name)).limit(1);
        if (!role) throw new InternalServerErrorException(`Роль ${name} не найдена`);
        return role;
    }
    async assertEventAvailable(tx: DrizzleExecutor, eventId: number) {
        const [event] = await tx.select().from(events).where(and(eq(events.eventId, eventId), availableModeratorEvent())).limit(1);
        if (!event) throw new ConflictException('Мероприятие недоступно для назначения');
        return event;
    }
    getAvailableEvents() {
        return this.database.db.select({ eventId: events.eventId, title: events.title, startDate: events.startDate, endDate: events.endDate, endsAt: sql<Date | null>`${scheduledEventEnd()}`.mapWith({ mapFromDriverValue: (value: unknown) => value == null ? null : new Date(String(value)) }) }).from(events).where(availableModeratorEvent()).orderBy(asc(events.startDate));
    }
    getAssignments(userId: number) {
        return this.database.db.select({ eventId: events.eventId, title: events.title, startDate: events.startDate, endDate: events.endDate, endsAt: sql<Date | null>`${scheduledEventEnd()}`.mapWith({ mapFromDriverValue: (value: unknown) => value == null ? null : new Date(String(value)) }), assignedAt: eventModerators.assignedAt, revokedAt: eventModerators.revokedAt, active: sql<boolean>`coalesce(${activeModeratorEvent()}, false)` }).from(eventModerators).innerJoin(events, eq(events.eventId, eventModerators.eventId)).where(eq(eventModerators.userId, userId)).orderBy(asc(events.startDate));
    }
    assign(userId: number, eventId: number) { return this.database.db.transaction(tx => this.assignInTransaction(tx, userId, eventId)); }
    async assignInTransaction(tx: DrizzleExecutor, userId: number, eventId: number) {
        const [user] = await tx.select().from(users).where(eq(users.userId, userId)).for('update').limit(1);
        if (!user) throw new NotFoundException('Пользователь не найден');
        const ordinary = await this.role(tx, 'user');
        const moderator = await this.role(tx, 'moderator');
        if (user.roleId !== ordinary.roleId && user.roleId !== moderator.roleId) throw new ConflictException('Недопустимая роль пользователя');
        await this.assertEventAvailable(tx, eventId);
        await tx.insert(eventModerators).values({ userId, eventId, assignedAt: new Date(), revokedAt: null }).onConflictDoUpdate({ target: [eventModerators.eventId, eventModerators.userId], set: { revokedAt: null, assignedAt: sql`case when ${eventModerators.revokedAt} is null then ${eventModerators.assignedAt} else now() end` } });
        await tx.update(users).set({ roleId: moderator.roleId }).where(eq(users.userId, userId));
        return { userId, eventId, role: 'moderator' };
    }
    private activeAssignments(tx: DrizzleExecutor) {
        return tx.select({ eventId: eventModerators.eventId }).from(eventModerators).innerJoin(events, eq(events.eventId, eventModerators.eventId)).where(and(eq(eventModerators.userId, users.userId), activeModeratorEvent()));
    }
    private async reconcile(tx: DrizzleExecutor, userId: number) {
        const moderator = await this.role(tx, 'moderator');
        const ordinary = await this.role(tx, 'user');
        await tx.update(users).set({ roleId: ordinary.roleId }).where(and(eq(users.userId, userId), eq(users.roleId, moderator.roleId), notExists(this.activeAssignments(tx))));
    }
    async reconcileUser(userId: number) {
        await this.database.db.transaction(async tx => {
            await tx.select({ id: users.userId }).from(users).where(eq(users.userId, userId)).for('update');
            await this.reconcile(tx, userId);
        });
    }
    async reconcileAll() {
        const moderator = await this.role(this.database.db, 'moderator');
        const candidates = await this.database.db.select({ userId: users.userId }).from(users).where(and(eq(users.roleId, moderator.roleId), notExists(this.activeAssignments(this.database.db))));
        for (const { userId } of candidates) await this.reconcileUser(userId);
    }
    async revoke(userId: number, eventId: number) {
        return this.database.db.transaction(async tx => {
            await tx.select({ id: users.userId }).from(users).where(eq(users.userId, userId)).for('update');
            const [assignment] = await tx.update(eventModerators).set({ revokedAt: sql`coalesce(${eventModerators.revokedAt}, now())` }).where(and(eq(eventModerators.userId, userId), eq(eventModerators.eventId, eventId))).returning();
            if (!assignment) throw new NotFoundException('Назначение не найдено');
            await this.reconcile(tx, userId);
            return { success: true, userId, eventId };
        });
    }
}
