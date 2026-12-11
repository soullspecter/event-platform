import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../config/database.module';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { CertificatesStorageService } from './certificates-storage.service';
import { CertificateFontService } from './services/certificate-font.service';
import { CertificateGenerationService } from './services/certificate-generation.service';
import { FioLayoutService } from './services/fio-layout.service';

@Module({
    imports: [DatabaseModule],
    controllers: [CertificatesController],
    providers: [CertificatesService, CertificatesStorageService, CertificateGenerationService, CertificateFontService, FioLayoutService, RolesGuard],
    exports: [CertificatesService, CertificateGenerationService, CertificateFontService],
})
export class CertificatesModule {}
