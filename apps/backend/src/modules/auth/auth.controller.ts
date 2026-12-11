import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards, Param } from '@nestjs/common';
import { FastifyRequest } from 'fastify';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RegisterModeratorInvitationDto } from './dto/register-moderator-invitation.dto';

interface AuthenticatedRequest extends FastifyRequest {
    user: {
        userId: number;
        email: string;
        roles: string[];
    };
}

@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) {}

    @Post('moderator-invitations')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin')
    async createModeratorInvitation(@Req() req: AuthenticatedRequest) {
        return this.authService.createModeratorInvitation(req.user.userId);
    }

    @Get('moderator-invitations/:token')
    async getModeratorInvitation(@Param('token') token: string) {
        return this.authService.getModeratorInvitation(token);
    }

    @Post('moderator-invitations/:token/register')
    @HttpCode(HttpStatus.CREATED)
    async registerModeratorByInvitation(@Param('token') token: string, @Body() dto: RegisterModeratorInvitationDto) {
        return this.authService.registerModeratorByInvitation(token, dto);
    }

    @Post('register')
    @HttpCode(HttpStatus.CREATED)
    async register(@Body() dto: RegisterDto) {
        return this.authService.register(dto);
    }

    @Post('register-admin')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin')
    @HttpCode(HttpStatus.CREATED)
    async registerAdmin(@Body() dto: RegisterDto) {
        return this.authService.registerAdmin(dto);
    }

    @Post('login')
    @HttpCode(HttpStatus.OK)
    async login(@Body() dto: LoginDto) {
        return this.authService.login(dto);
    }

    @Get('profile')
    @UseGuards(JwtAuthGuard)
    async getProfile(@Req() req: AuthenticatedRequest) {
        const user = await this.authService.getProfile(req.user.userId);

        return {
            message: 'Профиль загружен успешно',
            user,
        };
    }
}
