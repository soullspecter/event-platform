import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../../config/database.module';
import { LocationsModule } from '../locations/locations.module';
import { LocationPlacesService } from './location-places.service';

@Module({
    imports: [DatabaseModule, LocationsModule],
    providers: [LocationPlacesService],
    exports: [LocationPlacesService],
})
export class LocationPlacesModule {}
