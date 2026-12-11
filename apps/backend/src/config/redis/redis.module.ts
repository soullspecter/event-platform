import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';
import { RedisService } from './redis.service';

@Module({
    providers: [
        {
            provide: REDIS_CLIENT,
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
                const url = config.get<string>('REDIS_URL');
                if (!url) throw new Error('REDIS_URL is required');
                return new Redis(url, {
                    lazyConnect: false,
                    maxRetriesPerRequest: 2,
                    enableReadyCheck: true,
                    retryStrategy: (attempt) => Math.min(attempt * 250, 3000),
                });
            },
        },
        RedisService,
    ],
    exports: [RedisService],
})
export class RedisModule {}
