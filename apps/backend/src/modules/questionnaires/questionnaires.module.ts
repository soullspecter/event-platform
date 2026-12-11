import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../config/database.module';
import { QuestionnairesController } from './questionnaires.controller';
import { QuestionnairesService } from './questionnaires.service';

@Module({
    imports: [DatabaseModule],
    controllers: [QuestionnairesController],
    providers: [QuestionnairesService],
    exports: [QuestionnairesService],
})
export class QuestionnairesModule {}
