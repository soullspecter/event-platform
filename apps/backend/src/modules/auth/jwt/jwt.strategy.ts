import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../../../config/database.service';
import { users, roles } from '../../../../drizzle/schema';
import { EncryptionService } from '../../../common/crypto/encryption.service';
import { ACCESS_TOKEN_ALGORITHM, ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER } from '../auth.constants';
import { SessionService } from '../session.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        config: ConfigService,
        private readonly database: DatabaseService,
        private readonly encryption: EncryptionService,
        private readonly sessions: SessionService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
            algorithms: [ACCESS_TOKEN_ALGORITHM],
            issuer: ACCESS_TOKEN_ISSUER,
            audience: ACCESS_TOKEN_AUDIENCE,
        });
    }
    async validate(payload: { sub: number; sid?: string }) {
        if (!Number.isInteger(payload.sub) || payload.sub <= 0 || typeof payload.sid !== 'string') {
            throw new UnauthorizedException();
        }

        if (!(await this.sessions.isActive(payload.sid))) {
            throw new UnauthorizedException('Сессия завершена');
        }

        const [row] = await this.database.db
            .select({
                user: users,
                roleName: roles.roleName,
            })
            .from(users)
            .leftJoin(roles, eq(users.roleId, roles.roleId))
            .where(eq(users.userId, payload.sub))
            .limit(1);

        if (!row || !row.roleName) {
            throw new UnauthorizedException('Пользователь не найден');
        }

        return {
            userId: row.user.userId,
            email: this.encryption.decrypt(row.user.email),
            roles: [row.roleName],
        };
    }
}
