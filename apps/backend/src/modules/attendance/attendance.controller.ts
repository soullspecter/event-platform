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
@Roles('attendance', 'admin')
export class AttendanceController {
    constructor(private readonly moderatorService: AttendanceService) {}

    @Get('events')
    getEvents() {
        return this.moderatorService.getEvents();
    }

    @Get('events/:eventId/participants')
    getEventParticipants(@Param('eventId', ParseIntPipe) eventId: number) {
        return this.moderatorService.getEventParticipants(eventId);
    }

    @Patch('registrations/:registrationId/attendance')
    updateAttendance(@Param('registrationId', ParseIntPipe) registrationId: number, @Body() dto: UpdateAttendanceDto, @CurrentUser() user: AuthUser) {
        return this.moderatorService.updateAttendance(registrationId, user.userId, dto.status);
    }
}
