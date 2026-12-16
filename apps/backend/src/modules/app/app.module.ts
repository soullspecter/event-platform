import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { DatabaseModule } from '../../config/database.module';
import { EncryptionModule } from '../../common/crypto/encryption.module';

import { UsersModule } from '../users/users.module';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events-module/events/events.module';
import { QuestionnairesModule } from '../questionnaires/questionnaires.module';
import { RegistrationsModule } from '../registrations/registrations.module';
import { ProgramSelectionsModule } from '../program-selections/program-selections.module';
import { AttendanceModule } from '../attendance/attendance.module';

import { DocumentImportModule } from '../document-import/document-import.module';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
        }),

        DatabaseModule,
        EncryptionModule,

        UsersModule,
        AuthModule,
        EventsModule,
        QuestionnairesModule,
        RegistrationsModule,
        ProgramSelectionsModule,
        AttendanceModule,
        DocumentImportModule,
    ],
})
export class AppModule {}
