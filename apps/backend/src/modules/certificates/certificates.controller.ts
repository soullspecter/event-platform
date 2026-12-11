import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, StreamableFile, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthUser } from '../auth/types/jwt-payload.type';
import { UploadCertificateFileDto } from './dto/upload-certificate-file.dto';
import { CertificatesStorageService } from './certificates-storage.service';
import { CertificateGenerationService } from './services/certificate-generation.service';
import { CertificateFontService } from './services/certificate-font.service';

type AuthenticatedRequest = FastifyRequest & {
    user: AuthUser;
};

@Controller('certificates')
@UseGuards(JwtAuthGuard)
export class CertificatesController {
    constructor(
        private readonly storage: CertificatesStorageService,
        private readonly generation: CertificateGenerationService,
        private readonly fontLibrary: CertificateFontService,
    ) {}

    @Post('upload')
    @UseGuards(RolesGuard)
    @Roles('admin', 'employee')
    upload(@Body() dto: UploadCertificateFileDto) {
        return this.storage.upload(dto.fileName, dto.category, dto.contentType, dto.base64);
    }

    @Post('fonts/seed')
    @UseGuards(RolesGuard)
    @Roles('admin', 'employee')
    seedFonts() {
        return this.fontLibrary.seedBuiltinFonts();
    }

    @Get('my')
    getMyCertificates(@Req() request: AuthenticatedRequest) {
        return this.generation.getMyCertificates(request.user.userId);
    }

    @Get('events/:eventId/download')
    async downloadForCurrentUser(@Param('eventId', ParseIntPipe) eventId: number, @Req() request: AuthenticatedRequest): Promise<StreamableFile> {
        const result = await this.generation.generateForUser(eventId, request.user.userId);

        return new StreamableFile(result.buffer, {
            type: 'application/pdf',
            disposition: `attachment; filename="${result.fileName}"`,
        });
    }

    @Get('fonts')
    getFonts() {
        return this.fontLibrary.findAll();
    }
}
