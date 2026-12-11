import { BadRequestException, Injectable } from '@nestjs/common';

import { events } from '../../../../drizzle/schema';
import { timeToSeconds } from './utils/time.util';

type EventRecord = typeof events.$inferSelect;

type SlotFields = {
    itemDate: string | null;
    startTime: string | null;
    endTime: string | null;
};

@Injectable()
export class CommonScheduleValidator {
    validateSlot(event: EventRecord, slot: SlotFields): void {
        if (slot.startTime && slot.endTime && timeToSeconds(slot.endTime) <= timeToSeconds(slot.startTime)) {
            throw new BadRequestException('Время окончания должно быть позже времени начала');
        }

        if (slot.itemDate) {
            if (event.startDate && slot.itemDate < event.startDate) {
                throw new BadRequestException('Дата пункта расписания раньше даты начала мероприятия');
            }

            if (event.endDate && slot.itemDate > event.endDate) {
                throw new BadRequestException('Дата пункта расписания позже даты окончания мероприятия');
            }
        }
    }
}
