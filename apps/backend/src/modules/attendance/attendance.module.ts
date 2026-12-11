import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Event } from '../events-module/events/entity/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';

@Module({
    imports: [TypeOrmModule.forFeature([Event, Registration])],
    controllers: [AttendanceController],
    providers: [AttendanceService],
})
export class AttendanceModule {}
