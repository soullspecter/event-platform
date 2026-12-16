import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyReply, FastifyRequest } from 'fastify';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { CreateModeratorInvitationDto } from './dto/create-moderator-invitation.dto';
import { RegisterModeratorInvitationDto } from './dto/register-moderator-invitation.dto';

import { JwtAuthGuard } from './jwt/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

import { AUTH_SESSION_TTL_SECONDS } from './session.service';

type AuthenticatedRequest = FastifyRequest & {
    user: {
        userId: number;
        email: string;
        roles: string[];
    };
};

type AuthResult = {
    accessToken: string;
    refreshToken: string;
    user: unknown;
};

type SameSite = 'lax' | 'strict' | 'none';

@Controller('auth')
export class AuthController {
    constructor(
        private readonly authService: AuthService,
        private readonly config: ConfigService,
    ) {}

    private sameSite(): SameSite {
        const configured = String(this.config.get('AUTH_COOKIE_SAME_SITE') ?? 'lax').toLowerCase();

        if (configured === 'strict' || configured === 'none' || configured === 'lax') {
            return configured;
        }

        return 'lax';
    }

    private cookieName(): string {
        return this.config.get('NODE_ENV') === 'production' ? '__Secure-refresh_token' : 'refresh_token';
    }

    private cookieOptions() {
        const sameSite = this.sameSite();
        const secure = this.config.get('NODE_ENV') === 'production' || sameSite === 'none';
        const domain = this.config.get<string>('AUTH_COOKIE_DOMAIN');

        return {
            httpOnly: true,
            secure,
            sameSite,
            path: '/auth',
            maxAge: AUTH_SESSION_TTL_SECONDS,
            ...(domain ? { domain } : {}),
        };
    }

    private setRefreshCookie(reply: FastifyReply, token: string): void {
        reply.setCookie(this.cookieName(), token, this.cookieOptions());
    }

    private clearRefreshCookie(reply: FastifyReply): void {
        reply.clearCookie(this.cookieName(), this.cookieOptions());
    }

    private preventCaching(reply: FastifyReply): void {
        reply.header('Cache-Control', 'no-store, private, max-age=0');
        reply.header('Pragma', 'no-cache');
        reply.header('Referrer-Policy', 'no-referrer');
    }

    private assertTrustedOrigin(request: FastifyRequest): void {
        const origin = request.headers.origin;

        const allowed = (this.config.get<string>('CORS_ORIGINS') ?? 'http://localhost:5173,http://127.0.0.1:5173')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean);

        if (!origin || !allowed.includes(origin)) {
            throw new ForbiddenException('Недоверенный источник запроса');
        }
    }

    private readRefreshCookie(request: FastifyRequest): string | undefined {
        return (
            request as FastifyRequest & {
                cookies?: Record<string, string>;
            }
        ).cookies?.[this.cookieName()];
    }

    private sendAuth(reply: FastifyReply, result: AuthResult) {
        this.preventCaching(reply);
        this.setRefreshCookie(reply, result.refreshToken);

        return {
            accessToken: result.accessToken,
            user: result.user,
        };
    }

    @Post('moderator-invitations')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    async createModeratorInvitation(@Body() dto: CreateModeratorInvitationDto) {
        return this.authService.createModeratorInvitation(dto.eventId);
    }

    @Get('moderator-invitations/:token')
    async getModeratorInvitation(@Param('token') token: string) {
        return this.authService.getModeratorInvitation(token);
    }

    @Post('moderator-invitations/:id/cancel')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    async cancelModeratorInvitation(@Param('id') id: string) {
        return this.authService.cancelModeratorInvitation(id);
    }

    @Post('moderator-invitations/:token/accept')
    @UseGuards(JwtAuthGuard)
    @HttpCode(HttpStatus.OK)
    async acceptModeratorInvitation(@Req() request: AuthenticatedRequest, @Param('token') token: string) {
        this.assertTrustedOrigin(request);
        return this.authService.acceptModeratorInvitation(token, request.user.userId);
    }

    @Post('moderator-invitations/:token/register')
    @HttpCode(HttpStatus.CREATED)
    async registerModeratorByInvitation(@Req() request: FastifyRequest, @Param('token') token: string, @Body() dto: RegisterModeratorInvitationDto, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);

        return this.sendAuth(reply, await this.authService.registerModeratorByInvitation(token, dto));
    }

    @Post('register')
    @HttpCode(HttpStatus.CREATED)
    async register(@Req() request: FastifyRequest, @Body() dto: RegisterDto, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);

        return this.sendAuth(reply, await this.authService.register(dto));
    }

    @Post('register-admin')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    @HttpCode(HttpStatus.CREATED)
    async registerAdmin(@Req() request: FastifyRequest, @Body() dto: RegisterDto, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);

        return this.sendAuth(reply, await this.authService.registerAdmin(dto));
    }

    @Post('register-employee')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'employee')
    @HttpCode(HttpStatus.CREATED)
    async registerEmployee(@Req() request: FastifyRequest, @Body() dto: RegisterDto, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);

        return this.sendAuth(reply, await this.authService.registerEmployee(dto));
    }

    @Post('login')
    @HttpCode(HttpStatus.OK)
    async login(@Req() request: FastifyRequest, @Body() dto: LoginDto, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);

        return this.sendAuth(reply, await this.authService.login(dto));
    }

    @Post('refresh')
    @HttpCode(HttpStatus.OK)
    async refresh(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);
        this.preventCaching(reply);

        const result = await this.authService.refresh(this.readRefreshCookie(request));

        this.setRefreshCookie(reply, result.refreshToken);

        return {
            accessToken: result.accessToken,
        };
    }

    @Post('logout')
    @HttpCode(HttpStatus.NO_CONTENT)
    async logout(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
        this.assertTrustedOrigin(request);
        this.preventCaching(reply);

        await this.authService.logout(this.readRefreshCookie(request));

        this.clearRefreshCookie(reply);
    }

    @Get('profile')
    @UseGuards(JwtAuthGuard)
    async getProfile(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) reply: FastifyReply) {
        this.preventCaching(reply);

        return {
            message: 'Профиль загружен успешно',
            user: await this.authService.getProfile(req.user.userId),
        };
    }
}
