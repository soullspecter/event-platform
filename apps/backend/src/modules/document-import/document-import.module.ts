import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../config/database.module';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../../common/guards/roles.guard';
import { DocumentImportController } from './document-import.controller';
import { DocumentImportService } from './document-import.service';

@Module({
    imports: [DatabaseModule, AuthModule],
    controllers: [DocumentImportController],
    providers: [DocumentImportService, RolesGuard],
})
export class DocumentImportModule {}
