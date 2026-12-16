import { and, eq, isNull, sql } from 'drizzle-orm';
import { events, eventModerators, programs, programSchedule, scheduleItems, commonScheduleItems } from '../../../drizzle/schema';

export const MODERATOR_GRACE_PERIOD_MINUTES = 30;
// Calculate from persisted schedules, including changes made through individual CRUD routes.
// PostgreSQL GREATEST ignores NULL arguments; both empty schedules yield NULL.
export function scheduledEventEnd() {
    const eventId = sql`${events}.${sql.identifier(events.eventId.name)}`;
    return sql<Date | null>`greatest(
        (select max((${scheduleItems.itemDate}::date + ${scheduleItems.endTime}::time) at time zone 'Asia/Yekaterinburg')
         from ${programSchedule}
         join ${programs} on ${programs.programId} = ${programSchedule.programId}
         join ${scheduleItems} on ${scheduleItems.scheduleItemId} = ${programSchedule.scheduleItemId}
         where ${programs.eventId} = ${eventId}),
        (select max((${commonScheduleItems.itemDate}::date + ${commonScheduleItems.endTime}::time) at time zone 'Asia/Yekaterinburg')
         from ${commonScheduleItems}
         where ${commonScheduleItems.eventId} = ${eventId})
    )`.mapWith({ mapFromDriverValue: (value: unknown) => value == null ? null : new Date(String(value)) });
}
export function availableModeratorEvent() {
    return and(eq(events.status, 'published'), sql`${scheduledEventEnd()} + interval '30 minutes' > clock_timestamp()`);
}
export function activeModeratorEvent() {
    return and(isNull(eventModerators.revokedAt), availableModeratorEvent());
}
