import { IsIn } from 'class-validator';
import type { AttendanceStatus } from '../../registrations/entities/registration.entity';

export class UpdateAttendanceDto {
    @IsIn(['present', 'absent'])
    status: Exclude<AttendanceStatus, 'pending'>;
}
