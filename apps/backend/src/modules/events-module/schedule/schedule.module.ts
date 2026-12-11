import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../../config/database.module';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { CommonScheduleModule } from '../common-schedule/common-schedule.module';
import { LocationPlacesModule } from '../location-places/location-places.module';

import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';

@Module({
    imports: [DatabaseModule, CommonScheduleModule, LocationPlacesModule],
    controllers: [ScheduleController],
    providers: [ScheduleService, RolesGuard],
    exports: [ScheduleService],
})
export class ScheduleModule {}
