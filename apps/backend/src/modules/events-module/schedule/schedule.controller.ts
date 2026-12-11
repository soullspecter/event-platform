import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';

import { SaveScheduleItemDto } from './dto/save-schedule-item.dto';
import { ScheduleService } from './schedule.service';

@Controller('schedule/:eventId')
export class ScheduleController {
    constructor(private readonly scheduleService: ScheduleService) {}

    @Get()
    findPublished(@Param('eventId', ParseIntPipe) eventId: number) {
        return this.scheduleService.findPublished(eventId);
    }

    @Get('mine')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    findMine(@Param('eventId', ParseIntPipe) eventId: number) {
        return this.scheduleService.findMine(eventId);
    }

    @Patch(':scheduleItemId')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    update(@Param('eventId', ParseIntPipe) eventId: number, @Param('scheduleItemId', ParseIntPipe) scheduleItemId: number, @Body() dto: SaveScheduleItemDto) {
        return this.scheduleService.update(eventId, scheduleItemId, dto);
    }

    @Delete(':scheduleItemId')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    remove(@Param('eventId', ParseIntPipe) eventId: number, @Param('scheduleItemId', ParseIntPipe) scheduleItemId: number) {
        return this.scheduleService.remove(eventId, scheduleItemId);
    }
}
