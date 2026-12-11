import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../drizzle/schema';
import { DRIZZLE_DB, PG_POOL } from './database.constants';
import { DatabaseService } from './database.service';

@Module({
    providers: [
        {
            provide: PG_POOL,
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
                const connectionString = config.get<string>('DATABASE_URL');

                const common = {
                    max: Number(config.get('DB_POOL_MAX') ?? 5),
                    idleTimeoutMillis: 30_000,
                    connectionTimeoutMillis: 10_000,
                    keepAlive: true,
                };

                const ssl = {
                    rejectUnauthorized: false,
                };

                if (connectionString) {
                    return new Pool({
                        connectionString,
                        ssl,
                        ...common,
                    });
                }

                return new Pool({
                    host: config.getOrThrow<string>('DB_HOST'),
                    port: Number(config.get('DB_PORT') ?? 5432),
                    user: config.getOrThrow<string>('DB_USERNAME'),
                    password: config.getOrThrow<string>('DB_PASSWORD'),
                    database: config.getOrThrow<string>('DB_DATABASE'),
                    ssl,
                    ...common,
                });
            },
        },
        {
            provide: DRIZZLE_DB,
            inject: [PG_POOL],
            useFactory: (pool: Pool) => drizzle(pool, { schema }),
        },
        DatabaseService,
    ],
    exports: [DatabaseService, DRIZZLE_DB],
})
export class DatabaseModule {}
