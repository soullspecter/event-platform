import { BadRequestException, Controller, HttpCode, PayloadTooLargeException, Post, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { extname, basename } from 'node:path';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { DocumentImportService } from './document-import.service';

@Controller('document-import')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'employee')
export class DocumentImportController {
    constructor(private readonly service: DocumentImportService) {}

    @Post()
    @HttpCode(200)
    async importDocument(@Req() req: FastifyRequest) {
        if (!req.isMultipart()) throw new BadRequestException('Ожидается multipart/form-data');
        let file: { name: string; bytes: Buffer } | undefined;
        try {
            for await (const part of req.parts({ limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 } })) {
                if (part.type !== 'file' || part.fieldname !== 'file') {
                    throw new BadRequestException('Ожидается только поле file');
                }
                const bytes = await part.toBuffer();
                if (part.file.truncated) throw new PayloadTooLargeException('Файл превышает 20 МБ');
                file = { name: basename(part.filename), bytes };
            }
        } catch (error) {
            if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
                throw new PayloadTooLargeException('Файл превышает 20 МБ');
            }
            if (error instanceof BadRequestException || error instanceof PayloadTooLargeException) throw error;
            throw new BadRequestException('Некорректная загрузка файла');
        }
        if (!file || !file.bytes.length) throw new BadRequestException('Файл не передан или пуст');
        if (!['.doc', '.docx', '.md'].includes(extname(file.name).toLowerCase())) {
            throw new BadRequestException('Поддерживаются .doc, .docx, .md');
        }
        return this.service.extract(file.name, file.bytes);
    }
}
