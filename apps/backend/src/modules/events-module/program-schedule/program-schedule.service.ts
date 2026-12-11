import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';

import { DatabaseService } from '../../../config/database.service';
import { programSchedule } from '../../../../drizzle/schema';

@Injectable()
export class ProgramScheduleService {
    constructor(private readonly database: DatabaseService) {}

    async findByProgram(programId: number) {
        return this.database.db.select().from(programSchedule).where(eq(programSchedule.programId, programId)).orderBy(asc(programSchedule.scheduleItemId));
    }
}
