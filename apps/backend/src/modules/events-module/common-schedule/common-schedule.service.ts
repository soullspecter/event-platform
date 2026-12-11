import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { Event } from '../events/entity/event.entity';
import { LocationPlacesService } from '../location-places/location-places.service';

import { CommonScheduleValidator } from './common-schedule.validator';
import { SaveCommonScheduleItemDto } from './dto/save-common-schedule-item.dto';
import { CommonScheduleItem } from './entity/common-schedule-item.entity';
import { CommonScheduleItemName } from './entity/common-schedule-item-name.entity';
import { normalizeTime } from './utils/time.util';

@Injectable()
export class CommonScheduleService {
    constructor(
        private readonly dataSource: DataSource,
        private readonly locationPlacesService: LocationPlacesService,
        private readonly validator: CommonScheduleValidator,
    ) {}

    async findAllByEvent(eventId: number, manager: EntityManager = this.dataSource.manager) {
        const items = await manager.getRepository(CommonScheduleItem).find({
            where: { eventId },
            relations: {
                locationPlace: {
                    location: true,
                },
            },
            order: {
                itemDate: 'ASC',
                startTime: 'ASC',
                commonItemId: 'ASC',
            },
        });

        if (items.length === 0) return [];

        const names = await manager.getRepository(CommonScheduleItemName).find({
            where: {
                commonItemId: In(items.map((item) => item.commonItemId)),
            },
            order: {
                commonScheduleItemNameId: 'ASC',
            },
        });

        const namesByItem = new Map<number, string[]>();

        for (const item of names) {
            const itemNames = namesByItem.get(item.commonItemId) ?? [];
            itemNames.push(item.name);
            namesByItem.set(item.commonItemId, itemNames);
        }

        return items.map((item) => ({
            ...item,
            names: namesByItem.get(item.commonItemId) ?? [],
        }));
    }

    async create(eventId: number, dto: SaveCommonScheduleItemDto) {
        return this.dataSource.transaction(async (manager) => {
            const event = await this.findEvent(manager, eventId);
            const repository = manager.getRepository(CommonScheduleItem);

            let item = repository.create({
                eventId,
            });

            await this.applyDto(manager, event, item, dto);

            item = await repository.save(item);

            if (dto.names !== undefined) {
                await this.replaceNames(manager, item.commonItemId, dto.names);
            }

            return this.findItemWithNames(manager, eventId, item.commonItemId);
        });
    }

    async update(eventId: number, commonItemId: number, dto: SaveCommonScheduleItemDto) {
        return this.dataSource.transaction(async (manager) => {
            const event = await this.findEvent(manager, eventId);
            const repository = manager.getRepository(CommonScheduleItem);

            const item = await repository.findOne({
                where: {
                    eventId,
                    commonItemId,
                },
            });

            if (!item) {
                throw new NotFoundException('Пункт общего расписания не найден у этого мероприятия');
            }

            const changed = await this.applyDto(manager, event, item, dto);

            if (changed) {
                await repository.save(item);
            }

            if (dto.names !== undefined) {
                await this.replaceNames(manager, commonItemId, dto.names);
            }

            return this.findItemWithNames(manager, eventId, commonItemId);
        });
    }

    async replaceForEvent(manager: EntityManager, event: Event, dtos: SaveCommonScheduleItemDto[]): Promise<void> {
        const repository = manager.getRepository(CommonScheduleItem);

        const existing = await repository.find({
            where: {
                eventId: event.eventId,
            },
        });

        const existingById = new Map(existing.map((item) => [item.commonItemId, item]));

        const keptIds = new Set<number>();

        for (const dto of dtos) {
            let item: CommonScheduleItem;
            let isNew = false;

            if (dto.commonItemId != null) {
                const found = existingById.get(dto.commonItemId);

                if (!found) {
                    throw new BadRequestException(`Пункт общего расписания ${dto.commonItemId} не найден`);
                }

                if (keptIds.has(dto.commonItemId)) {
                    throw new BadRequestException(`Пункт общего расписания ${dto.commonItemId} передан дважды`);
                }

                item = found;
            } else {
                item = repository.create({
                    eventId: event.eventId,
                });

                isNew = true;
            }

            const changed = await this.applyDto(manager, event, item, dto);

            if (isNew || changed) {
                item = await repository.save(item);
            }

            if (dto.names !== undefined) {
                await this.replaceNames(manager, item.commonItemId, dto.names);
            }

            keptIds.add(item.commonItemId);
        }

        const removedIds = existing.filter((item) => !keptIds.has(item.commonItemId)).map((item) => item.commonItemId);

        if (removedIds.length > 0) {
            await repository.delete({
                eventId: event.eventId,
                commonItemId: In(removedIds),
            });
        }
    }

    async remove(eventId: number, commonItemId: number) {
        const result = await this.dataSource.getRepository(CommonScheduleItem).delete({
            eventId,
            commonItemId,
        });

        if (!result.affected) {
            throw new NotFoundException('Пункт общего расписания не найден у этого мероприятия');
        }

        return {
            message: 'Пункт общего расписания удалён',
        };
    }

    private async applyDto(manager: EntityManager, event: Event, item: CommonScheduleItem, dto: SaveCommonScheduleItemDto): Promise<boolean> {
        let changed = false;

        if (dto.itemDate !== undefined) {
            const value = dto.itemDate ?? null;

            if (item.itemDate !== value) {
                item.itemDate = value;
                changed = true;
            }
        }

        if (dto.startTime !== undefined) {
            const value = dto.startTime ? normalizeTime(dto.startTime) : null;

            if (item.startTime !== value) {
                item.startTime = value;
                changed = true;
            }
        }

        if (dto.endTime !== undefined) {
            const value = dto.endTime ? normalizeTime(dto.endTime) : null;

            if (item.endTime !== value) {
                item.endTime = value;
                changed = true;
            }
        }

        if (dto.location !== undefined) {
            const locationPlaceId = await this.locationPlacesService.resolveId(manager, dto);

            if (item.locationPlaceId !== locationPlaceId) {
                item.locationPlaceId = locationPlaceId;
                item.locationPlace = null;
                changed = true;
            }
        }

        this.validator.validateSlot(event, item);

        return changed;
    }

    /** Полностью заменяет список названий элемента. */
    private async replaceNames(manager: EntityManager, commonItemId: number, names?: string[] | null): Promise<void> {
        const repository = manager.getRepository(CommonScheduleItemName);

        await repository.delete({
            commonItemId,
        });

        const cleanedNames = this.cleanNames(names);

        if (cleanedNames.length === 0) return;

        const entities = cleanedNames.map((name) =>
            repository.create({
                commonItemId,
                name,
            }),
        );

        await repository.save(entities);
    }

    /** Возвращает названия без вложенных Entity. */
    private async findNames(manager: EntityManager, commonItemId: number): Promise<string[]> {
        const items = await manager.getRepository(CommonScheduleItemName).find({
            where: {
                commonItemId,
            },
            order: {
                commonScheduleItemNameId: 'ASC',
            },
        });

        return items.map((item) => item.name);
    }

    private async findItemWithNames(manager: EntityManager, eventId: number, commonItemId: number) {
        const item = await manager.getRepository(CommonScheduleItem).findOne({
            where: {
                eventId,
                commonItemId,
            },
            relations: {
                locationPlace: {
                    location: true,
                },
            },
        });

        if (!item) {
            throw new NotFoundException('Пункт общего расписания не найден у этого мероприятия');
        }

        return {
            ...item,
            names: await this.findNames(manager, commonItemId),
        };
    }

    private cleanNames(names?: string[] | null): string[] {
        if (!names) return [];

        return [
            ...new Set(
                names
                    .filter((name): name is string => typeof name === 'string')
                    .map((name) => name.trim())
                    .filter((name) => name.length > 0),
            ),
        ];
    }

    private async findEvent(manager: EntityManager, eventId: number): Promise<Event> {
        const event = await manager.getRepository(Event).findOne({
            where: {
                eventId,
            },
        });

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено');
        }

        return event;
    }
}
