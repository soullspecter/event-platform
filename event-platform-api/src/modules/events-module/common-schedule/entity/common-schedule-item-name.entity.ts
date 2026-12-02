import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { CommonScheduleItem } from './common-schedule-item.entity';

@Entity({ name: 'common_schedule_item_names' })
export class CommonScheduleItemName {
    @PrimaryGeneratedColumn({ name: 'common_schedule_item_name_id', type: 'integer' })
    commonScheduleItemNameId: number;

    @Column({ name: 'common_item_id', type: 'integer' })
    commonItemId: number;

    @ManyToOne(() => CommonScheduleItem, (item) => item.itemNames, {
        onDelete: 'CASCADE',
    })
    @JoinColumn({
        name: 'common_item_id',
        referencedColumnName: 'commonItemId',
    })
    commonScheduleItem: CommonScheduleItem;

    @Column({ name: 'name', type: 'varchar', length: 255 })
    name: string;
}
