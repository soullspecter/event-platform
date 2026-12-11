import { Module } from '@nestjs/common';

import { RolesGuard } from '../../../common/guards/roles.guard';
import { DatabaseModule } from '../../../config/database.module';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

@Module({
    imports: [DatabaseModule],
    controllers: [LocationsController],
    providers: [LocationsService, RolesGuard],
    exports: [LocationsService],
})
export class LocationsModule {}
