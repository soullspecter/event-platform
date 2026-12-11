import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../../config/database.module';
import { ProgramScheduleService } from './program-schedule.service';

@Module({
    imports: [DatabaseModule],
    providers: [ProgramScheduleService],
    exports: [ProgramScheduleService],
})
export class ProgramScheduleModule {}
