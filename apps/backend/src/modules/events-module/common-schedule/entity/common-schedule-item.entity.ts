import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

import { Event } from '../../events/entity/event.entity';
import { LocationPlace } from '../../location-places/entity/location-place.entity';
import { CommonScheduleItemName } from './common-schedule-item-name.entity';

@Entity({ name: 'common_schedule_items' })
export class CommonScheduleItem {
    @PrimaryGeneratedColumn({ name: 'common_item_id', type: 'integer' })
    commonItemId: number;

    @Column({ name: 'event_id', type: 'integer' })
    eventId: number;

    @ManyToOne(() => Event, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'event_id', referencedColumnName: 'eventId' })
    event: Event;

    @Column({ name: 'location_place_id', type: 'integer', nullable: true })
    locationPlaceId: number | null;

    @ManyToOne(() => LocationPlace, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'location_place_id', referencedColumnName: 'locationPlaceId' })
    locationPlace: LocationPlace | null;

    @Column({ name: 'item_date', type: 'date', nullable: true })
    itemDate: string | null;

    @Column({ name: 'start_time', type: 'time', nullable: true })
    startTime: string | null;

    @Column({ name: 'end_time', type: 'time', nullable: true })
    endTime: string | null;

    @OneToMany(() => CommonScheduleItemName, (itemName) => itemName.commonScheduleItem)
    itemNames: CommonScheduleItemName[];
}
