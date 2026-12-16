import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { JwtAuthGuard } from '../../auth/jwt/jwt-auth.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';

import { SaveEventDto } from './dto/save-event.dto';
import { EventsService } from './events.service';

type AuthenticatedRequest = FastifyRequest & {
    user: { userId: number; email: string; roles: string[] };
};

@Controller('events')
export class EventsController {
    constructor(private readonly eventsService: EventsService) {}

    @Post('drafts')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    createDraft(@Req() req: AuthenticatedRequest, @Body() dto: SaveEventDto) {
        return this.eventsService.createDraft(req.user.userId, dto);
    }

    @Post(':id/publish')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    publish(@Param('id', ParseIntPipe) id: number) {
        return this.eventsService.publish(id);
    }

    @Patch(':id/draft')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    updateDraft(@Param('id', ParseIntPipe) id: number, @Body() dto: SaveEventDto) {
        return this.eventsService.updateEvent(id, dto);
    }

    @Get('drafts')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    findDrafts() {
        return this.eventsService.findDrafts();
    }

    @Get('mine')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    findMine() {
        return this.eventsService.findMine();
    }

    @Get(':id/manage')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    findForManagement(@Param('id', ParseIntPipe) id: number) {
        return this.eventsService.findForManagement(id);
    }

    @Get()
    findPublished(@Query('period') period?: string) {
        return this.eventsService.findPublished(period);
    }

    @Get(':id')
    findPublishedById(@Param('id', ParseIntPipe) id: number) {
        return this.eventsService.findPublishedById(id);
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    remove(@Param('id', ParseIntPipe) id: number) {
        return this.eventsService.remove(id);
    }
}
