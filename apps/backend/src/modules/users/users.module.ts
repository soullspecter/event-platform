import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../config/database.module';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';

import { ModeratorAccessService } from './moderator-access.service';

@Module({
    imports: [DatabaseModule],
    controllers: [UsersController],
    providers: [UsersService, ModeratorAccessService],
    exports: [UsersService, ModeratorAccessService],
})
export class UsersModule {}
