import { Entity, PrimaryGeneratedColumn, Column, Unique, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entity/user.entity';
import { Event } from '../../events-module/events/entity/event.entity';

export type AttendanceStatus = 'pending' | 'present' | 'absent';

@Entity('registrations')
@Unique('uq_registrations_user_event', ['userId', 'eventId'])
export class Registration {
    @PrimaryGeneratedColumn({ name: 'registration_id' })
    registrationId: number;

    @Column({ name: 'user_id' })
    userId: number;

    @Column({ name: 'event_id' })
    eventId: number;

    @Column({ name: 'registered_at', type: 'timestamptz', default: () => 'now()' })
    registeredAt: Date;

    @Column({ name: 'attendance_status', type: 'varchar', length: 20, default: 'pending' })
    attendanceStatus: AttendanceStatus;

    @Column({ name: 'attendance_marked_at', type: 'timestamptz', nullable: true })
    attendanceMarkedAt: Date | null;

    @Column({ name: 'attendance_marked_by', type: 'integer', nullable: true })
    attendanceMarkedBy: number | null;

    @ManyToOne(() => User, { onDelete: 'RESTRICT' })
    @JoinColumn({ name: 'user_id', referencedColumnName: 'userId' })
    user: User;

    @ManyToOne(() => Event, { onDelete: 'RESTRICT' })
    @JoinColumn({ name: 'event_id', referencedColumnName: 'eventId' })
    event: Event;

    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'attendance_marked_by', referencedColumnName: 'userId' })
    attendanceModerator: User | null;
}
