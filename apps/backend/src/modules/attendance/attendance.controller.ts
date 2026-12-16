import { Body, Controller, Get, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';

import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthUser } from '../auth/types/jwt-payload.type';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { AttendanceService } from './attendance.service';
import { UpdateAttendanceDto } from './dto/update-attendance.dto';

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'employee', 'moderator')
export class AttendanceController {
    constructor(private readonly attendanceService: AttendanceService) {}

    @Get('events')
    getEvents(@CurrentUser() user: AuthUser) {
        return this.attendanceService.getEvents(user);
    }

    @Get('events/:eventId/participants')
    getEventParticipants(@Param('eventId', ParseIntPipe) eventId: number, @CurrentUser() user: AuthUser) {
        return this.attendanceService.getEventParticipants(eventId, user);
    }

    @Patch('registrations/:registrationId/attendance')
    updateAttendance(@Param('registrationId', ParseIntPipe) registrationId: number, @Body() dto: UpdateAttendanceDto, @CurrentUser() user: AuthUser) {
        return this.attendanceService.updateAttendance(registrationId, user, dto.status);
    }
}
