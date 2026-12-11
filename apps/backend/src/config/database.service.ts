import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { NodePgDatabase, NodePgTransaction } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import * as schema from '../../drizzle/schema';
import { DRIZZLE_DB, PG_POOL } from './database.constants';

export type DrizzleExecutor = NodePgDatabase<typeof schema> | NodePgTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>;

@Injectable()
export class DatabaseService implements OnModuleDestroy {
    constructor(
        @Inject(PG_POOL) private readonly pool: Pool,
        @Inject(DRIZZLE_DB) readonly db: NodePgDatabase<typeof schema>,
    ) {}

    async onModuleDestroy(): Promise<void> {
        await this.pool.end();
    }
}
