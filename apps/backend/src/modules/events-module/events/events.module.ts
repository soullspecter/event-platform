import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../../config/database.module';
import { RolesGuard } from '../../../common/guards/roles.guard';

import { CommonScheduleModule } from '../common-schedule/common-schedule.module';
import { ProgramsModule } from '../programs/programs.module';
import { ScheduleModule } from '../schedule/schedule.module';

import { QuestionnairesModule } from '../../questionnaires/questionnaires.module';
import { CertificatesModule } from '../../certificates/certificates.module';

import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
    imports: [DatabaseModule, ProgramsModule, ScheduleModule, CommonScheduleModule, QuestionnairesModule, CertificatesModule],
    controllers: [EventsController],
    providers: [EventsService, RolesGuard],
    exports: [EventsService],
})
export class EventsModule {}
