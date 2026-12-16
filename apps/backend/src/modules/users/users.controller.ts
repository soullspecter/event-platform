import {
    Body,
    Controller,
    Get,
    Param,
    ParseIntPipe,
    Delete,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';

import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { UsersService } from './users.service';
import { AssignModeratorDto } from './dto/assign-moderator.dto';
import { ModeratorAccessService } from './moderator-access.service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'employee')
export class UsersController {
    constructor(private readonly usersService: UsersService, private readonly moderatorAccess: ModeratorAccessService) {}

    @Get()
    findAll() {
        return this.usersService.findAll();
    }

    // Важно: search должен идти выше :id.
    @Get('search')
    search(@Query('q') query: string) {
        return this.usersService.search(query);
    }

    @Get('moderators/available-events')
    availableEvents() { return this.moderatorAccess.getAvailableEvents(); }
    @Get(':id/moderator-events')
    assignments(@Param('id', ParseIntPipe) id: number) { return this.moderatorAccess.getAssignments(id); }
    @Post(':id/moderator-events')
    assign(@Param('id', ParseIntPipe) id: number, @Body() dto: AssignModeratorDto) { return this.moderatorAccess.assign(id, dto.eventId); }
    @Delete(':id/moderator-events/:eventId')
    revoke(@Param('id', ParseIntPipe) id: number, @Param('eventId', ParseIntPipe) eventId: number) { return this.moderatorAccess.revoke(id, eventId); }

    @Get(':id')
    findById(@Param('id', ParseIntPipe) id: number) {
        return this.usersService.findById(id);
    }
}
