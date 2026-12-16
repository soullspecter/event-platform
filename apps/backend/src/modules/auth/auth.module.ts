import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';

import { DatabaseModule } from '../../config/database.module';
import { RedisModule } from '../../config/redis/redis.module';

import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt/jwt.strategy';
import { SessionService } from './session.service';

import { ACCESS_TOKEN_ALGORITHM, ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER, ACCESS_TOKEN_TTL } from './auth.constants';

import { UsersModule } from '../users/users.module';

@Module({
    imports: [
        DatabaseModule,
        UsersModule,
        RedisModule,
        PassportModule.register({
            defaultStrategy: 'jwt',
        }),
        JwtModule.registerAsync({
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
                const secret = config.getOrThrow<string>('JWT_SECRET');

                if (Buffer.byteLength(secret, 'utf8') < 32) {
                    throw new Error('JWT_SECRET must contain at least 32 bytes');
                }

                return {
                    secret,
                    signOptions: {
                        expiresIn: ACCESS_TOKEN_TTL,
                        algorithm: ACCESS_TOKEN_ALGORITHM,
                        issuer: ACCESS_TOKEN_ISSUER,
                        audience: ACCESS_TOKEN_AUDIENCE,
                    },
                };
            },
        }),
    ],
    controllers: [AuthController],
    providers: [AuthService, SessionService, JwtStrategy],
    exports: [AuthService, SessionService],
})
export class AuthModule {}
