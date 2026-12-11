import { Module } from '@nestjs/common';

import { RolesGuard } from '../../../common/guards/roles.guard';
import { DatabaseModule } from '../../../config/database.module';
import { LocationPlacesModule } from '../location-places/location-places.module';

import { CommonScheduleController } from './common-schedule.controller';
import { CommonScheduleService } from './common-schedule.service';
import { CommonScheduleValidator } from './common-schedule.validator';

@Module({
    imports: [DatabaseModule, LocationPlacesModule],
    controllers: [CommonScheduleController],
    providers: [CommonScheduleService, RolesGuard, CommonScheduleValidator],
    exports: [CommonScheduleService],
})
export class CommonScheduleModule {}
