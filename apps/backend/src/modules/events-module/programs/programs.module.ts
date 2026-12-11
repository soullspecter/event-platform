import { Module } from '@nestjs/common';

import { RolesGuard } from '../../../common/guards/roles.guard';
import { DatabaseModule } from '../../../config/database.module';
import { LocationPlacesModule } from '../location-places/location-places.module';

import { ProgramsController } from './programs.controller';
import { ProgramsService } from './programs.service';

@Module({
    imports: [DatabaseModule, LocationPlacesModule],
    controllers: [ProgramsController],
    providers: [ProgramsService, RolesGuard],
    exports: [ProgramsService],
})
export class ProgramsModule {}
