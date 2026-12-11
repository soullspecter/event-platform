import { IsIn } from 'class-validator';

import type { AttendanceStatus } from '../../registrations/registration.types';

export class UpdateAttendanceDto {
    @IsIn(['present', 'absent'])
    status: Exclude<AttendanceStatus, 'pending'>;
}
