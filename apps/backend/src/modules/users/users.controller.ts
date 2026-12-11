import {
    Body,
    Controller,
    Get,
    Param,
    ParseIntPipe,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';

import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { UsersService } from './users.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'employee')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}

    @Get()
    findAll() {
        return this.usersService.findAll();
    }

    // Важно: search должен идти выше :id.
    @Get('search')
    search(@Query('q') query: string) {
        return this.usersService.search(query);
    }

    // Создание отдельного аккаунта модератора с одноразово
    // возвращаемым сгенерированным паролем.
    @Post('moderators')
    createModerator(@Body() dto: CreateModeratorDto) {
        return this.usersService.createModerator(dto);
    }

    // Назначение существующего пользователя модератором
    // или возврат его к обычной роли user.
    @Patch(':id/role')
    updateRole(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateUserRoleDto,
    ) {
        return this.usersService.updateRole(id, dto.role);
    }

    @Get(':id')
    findById(@Param('id', ParseIntPipe) id: number) {
        return this.usersService.findById(id);
    }
}
