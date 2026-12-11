import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../config/database.module';
import { ProgramSelectionsController } from './program-selections.controller';
import { ProgramSelectionsService } from './program-selections.service';

@Module({
    imports: [DatabaseModule],
    controllers: [ProgramSelectionsController],
    providers: [ProgramSelectionsService],
    exports: [ProgramSelectionsService],
})
export class ProgramSelectionsModule {}
