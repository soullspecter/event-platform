import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RolesGuard } from '../../common/guards/roles.guard';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entity/user.entity';
import { Event } from '../events-module/events/entity/event.entity';

import { Certificate } from './entities/certificate.entity';
import { CertificateTemplate } from './entities/certificate-template.entity';
import { CertificateTemplateField } from './entities/certificate-template-field.entity';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { CertificatesStorageService } from './certificates-storage.service';
import { CertificateGenerationService } from './services/certificate-generation.service';
import { FioLayoutService } from './services/fio-layout.service';
import { CertificateFont } from './entities/certificate-font.entity';
import { CertificateFontService } from './services/certificate-font.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([
    Certificate,
    CertificateTemplate,
    CertificateTemplateField,
    CertificateFont,
    Registration,
    Event,
    User,
]),
    ],
    controllers: [CertificatesController],
        providers: [
    CertificatesService,
    CertificatesStorageService,
    CertificateGenerationService,
    CertificateFontService,
    FioLayoutService,
    RolesGuard,
],
    exports: [
    CertificatesService,
    CertificateGenerationService,
    CertificateFontService,
],
})
export class CertificatesModule {}
