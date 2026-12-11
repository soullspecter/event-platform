import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { degrees, PDFDocument, PDFFont, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

import { EncryptionService } from '../../../common/crypto/encryption.service';
import { DatabaseService } from '../../../config/database.service';
import { certificateFontLibrary, certificateTemplateFields, certificateTemplates, certificates, events, registrations, users } from '../../../../drizzle/schema';

import { CertificatesStorageService } from '../certificates-storage.service';
import { CertificateFontService } from './certificate-font.service';
import { FioLayoutService } from './fio-layout.service';
import type { FioLayoutResult } from './fio-layout.service';

type EventRecord = typeof events.$inferSelect;
type TemplateRecord = typeof certificateTemplates.$inferSelect;
type FieldRecord = typeof certificateTemplateFields.$inferSelect;
type FontRecord = typeof certificateFontLibrary.$inferSelect;

type TemplateWithFields = TemplateRecord & {
    fields: FieldRecord[];
};

type UserProfile = {
    firstName: string | null;
    lastName: string | null;
    middleName: string | null;
};

export type GeneratedCertificate = {
    buffer: Buffer;
    fileName: string;
};

@Injectable()
export class CertificateGenerationService {
    constructor(
        private readonly database: DatabaseService,
        private readonly encryption: EncryptionService,
        private readonly storage: CertificatesStorageService,
        private readonly fioLayout: FioLayoutService,
        private readonly fontLibrary: CertificateFontService,
    ) {}

    async generateForUser(eventId: number, userId: number): Promise<GeneratedCertificate> {
        const [event] = await this.database.db.select().from(events).where(eq(events.eventId, eventId)).limit(1);

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено.');
        }

        const [registration] = await this.database.db
            .select({
                registrationId: registrations.registrationId,
            })
            .from(registrations)
            .where(and(eq(registrations.eventId, eventId), eq(registrations.userId, userId)))
            .limit(1);

        if (!registration) {
            throw new ForbiddenException('Получить сертификат могут только зарегистрированные участники мероприятия.');
        }

        const templates = await this.findTemplatesForEvent(eventId);

        if (templates.length === 0) {
            throw new NotFoundException('Администратор ещё не загрузил шаблон сертификата.');
        }

        if (templates.length > 1) {
            throw new ConflictException('У мероприятия обнаружено несколько шаблонов сертификата. Администратору необходимо оставить один.');
        }

        const template = templates[0];

        if (!template.pdfFilePath) {
            throw new ConflictException('У шаблона отсутствует PDF-файл.');
        }

        if (template.fields.length === 0) {
            throw new ConflictException('Администратор не настроил область ФИО в шаблоне.');
        }

        if (template.fields.length !== 1) {
            throw new ConflictException('Для текущего генератора требуется одна область ФИО в шаблоне.');
        }

        const [storedUser] = await this.database.db
            .select({
                firstName: users.firstName,
                lastName: users.lastName,
                middleName: users.middleName,
            })
            .from(users)
            .where(eq(users.userId, userId))
            .limit(1);

        if (!storedUser) {
            throw new NotFoundException('Пользователь не найден.');
        }

        const user: UserProfile = {
            firstName: this.encryption.decrypt(storedUser.firstName),
            lastName: this.encryption.decrypt(storedUser.lastName),
            middleName: this.encryption.decrypt(storedUser.middleName),
        };

        if (!user.lastName?.trim() || !user.firstName?.trim()) {
            throw new BadRequestException('Заполните фамилию и имя в профиле, прежде чем получать сертификат.');
        }

        const field = template.fields[0];

        let fontPath = field.fontFilePath;
        let isLibraryFont = false;

        if (!fontPath) {
            const libraryFont = await this.fontLibrary.findByFamilyAndStyle(field.fontName, field.fontStyle || 'normal');

            fontPath = libraryFont.storagePath;
            isLibraryFont = true;
        }

        const [templateBytes, fontBytes] = await Promise.all([this.storage.download(template.pdfFilePath, 'template'), this.storage.download(fontPath, 'font')]);

        const pdf = await PDFDocument.load(templateBytes);
        const pages = pdf.getPages();

        if (pages.length !== 1) {
            throw new BadRequestException('Шаблон сертификата должен состоять из одной страницы PDF.');
        }

        pdf.registerFontkit(fontkit);

        let font: PDFFont;

        try {
            font = await pdf.embedFont(fontBytes, {
                subset: true,
            });
        } catch {
            throw new BadRequestException('Не удалось прочитать загруженный шрифт. Загрузите корректный TTF или OTF-файл.');
        }

        const page = pages[0];
        const pageSize = page.getSize();

        const box = this.getFieldBox(field, pageSize.width, pageSize.height);

        const preferredFontSize = Number(field.fontSize);

        const minFontSize = Math.min(preferredFontSize, Math.max(6, Math.min(12, preferredFontSize * 0.55)));

        let layout: FioLayoutResult;

        try {
            layout = this.fioLayout.calculateFioLayout(
                {
                    lastName: user.lastName,
                    firstName: user.firstName,
                    middleName: user.middleName,
                },
                {
                    maxWidth: box.width,
                    maxHeight: box.height,
                    preferredFontSize,
                    minFontSize,
                    lineHeightMultiplier: Number(field.lineHeight) || 1.2,
                    fontSizeStep: 0.5,
                },
                (text, size) => font.widthOfTextAtSize(text, size),
            );
        } catch (error: unknown) {
            throw new BadRequestException(error instanceof Error ? error.message : 'Не удалось разместить ФИО в области сертификата.');
        }

        const color = this.parseHexColor(field.fontColor);

        const firstBaseline = box.top - (box.height - layout.totalHeight) / 2 - layout.fontSize;

        layout.lines.forEach((line, index) => {
            const textWidth = font.widthOfTextAtSize(line, layout.fontSize);

            let x = box.left;

            if (field.textAlign === 'center') {
                x += (box.width - textWidth) / 2;
            } else if (field.textAlign === 'right') {
                x += box.width - textWidth;
            }

            const y = firstBaseline - index * layout.lineHeight;

            const drawOptions = {
                y,
                size: layout.fontSize,
                font,
                color,
                xSkew: degrees(!isLibraryFont && field.fontStyle.includes('italic') ? -10 : 0),
            };

            if (!isLibraryFont && field.fontStyle.includes('bold')) {
                page.drawText(line, {
                    ...drawOptions,
                    x: x + 0.25,
                });
            }

            page.drawText(line, {
                ...drawOptions,
                x,
            });
        });

        const generatedBytes = await pdf.save();
        const generatedBuffer = Buffer.from(generatedBytes);

        const objectPath = await this.storage.uploadGeneratedPdf(generatedBuffer);

        await this.database.db
            .insert(certificates)
            .values({
                eventId,
                userId,
                templateId: template.templateId,
                filePath: objectPath,
            })
            .onConflictDoUpdate({
                target: [certificates.userId, certificates.templateId],
                set: {
                    eventId,
                    filePath: objectPath,
                },
            });

        return {
            buffer: generatedBuffer,
            fileName: `certificate-event-${eventId}.pdf`,
        };
    }

    async getMyCertificates(userId: number) {
        const [storedUsers, registrationRows] = await Promise.all([
            this.database.db
                .select({
                    firstName: users.firstName,
                    lastName: users.lastName,
                    middleName: users.middleName,
                })
                .from(users)
                .where(eq(users.userId, userId))
                .limit(1),

            this.database.db
                .select({
                    eventId: events.eventId,
                    title: events.title,
                    startDate: events.startDate,
                    endDate: events.endDate,
                })
                .from(registrations)
                .innerJoin(events, eq(events.eventId, registrations.eventId))
                .where(eq(registrations.userId, userId)),
        ]);

        if (registrationRows.length === 0) {
            return [];
        }

        const storedUser = storedUsers[0];

        const profile: UserProfile | null = storedUser
            ? {
                  firstName: this.encryption.decrypt(storedUser.firstName),
                  lastName: this.encryption.decrypt(storedUser.lastName),
                  middleName: this.encryption.decrypt(storedUser.middleName),
              }
            : null;

        const eventIds = registrationRows.map((row) => row.eventId);

        const templateRows = await this.database.db.select().from(certificateTemplates).where(inArray(certificateTemplates.eventId, eventIds)).orderBy(asc(certificateTemplates.templateId));

        const templateIds = templateRows.map((template) => template.templateId);

        const fieldRows =
            templateIds.length > 0
                ? await this.database.db.select().from(certificateTemplateFields).where(inArray(certificateTemplateFields.templateId, templateIds)).orderBy(asc(certificateTemplateFields.fieldId))
                : [];

        const fieldsByTemplate = new Map<number, FieldRecord[]>();

        for (const field of fieldRows) {
            const current = fieldsByTemplate.get(field.templateId) ?? [];

            current.push(field);
            fieldsByTemplate.set(field.templateId, current);
        }

        const templatesByEvent = new Map<number, TemplateWithFields[]>();

        for (const template of templateRows) {
            const current = templatesByEvent.get(template.eventId) ?? [];

            current.push({
                ...template,
                fields: fieldsByTemplate.get(template.templateId) ?? [],
            });

            templatesByEvent.set(template.eventId, current);
        }

        const availableFonts = await this.fontLibrary.findAll();

        return registrationRows.map((event) => {
            const eventTemplates = templatesByEvent.get(event.eventId) ?? [];

            const availability = this.getCertificateAvailability(event, eventTemplates, profile, availableFonts);

            return {
                eventId: event.eventId,
                title: event.title || 'Мероприятие без названия',
                startDate: event.startDate,
                endDate: event.endDate,
                canDownload: availability.canDownload,
                status: availability.status,
                message: availability.message,
            };
        });
    }

    private async findTemplatesForEvent(eventId: number): Promise<TemplateWithFields[]> {
        const templateRows = await this.database.db.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, eventId)).orderBy(asc(certificateTemplates.templateId));

        if (templateRows.length === 0) {
            return [];
        }

        const templateIds = templateRows.map((template) => template.templateId);

        const fields = await this.database.db
            .select()
            .from(certificateTemplateFields)
            .where(inArray(certificateTemplateFields.templateId, templateIds))
            .orderBy(asc(certificateTemplateFields.fieldId));

        const fieldsByTemplate = new Map<number, FieldRecord[]>();

        for (const field of fields) {
            const current = fieldsByTemplate.get(field.templateId) ?? [];

            current.push(field);
            fieldsByTemplate.set(field.templateId, current);
        }

        return templateRows.map((template) => ({
            ...template,
            fields: fieldsByTemplate.get(template.templateId) ?? [],
        }));
    }

    private getCertificateAvailability(
        _event: Pick<EventRecord, 'eventId' | 'title' | 'startDate' | 'endDate'>,
        templates: TemplateWithFields[],
        user: UserProfile | null,
        availableFonts: Array<Pick<FontRecord, 'family' | 'style'>>,
    ): {
        canDownload: boolean;
        status: 'available' | 'waiting' | 'unavailable';
        message: string;
    } {
        const unavailable = (message: string) => ({
            canDownload: false,
            status: 'unavailable' as const,
            message,
        });

        // Publication, event end date and issuance start checks
        // remain disabled to preserve the existing test-mode behavior.

        if (templates.length === 0) {
            return unavailable('Организатор ещё не загрузил шаблон сертификата.');
        }

        if (templates.length > 1) {
            return unavailable('У мероприятия обнаружено несколько шаблонов сертификата.');
        }

        const template = templates[0];

        if (!template.pdfFilePath) {
            return unavailable('У шаблона отсутствует PDF-файл.');
        }

        if (template.fields.length === 0) {
            return unavailable('Организатор ещё не настроил область ФИО.');
        }

        if (template.fields.length !== 1) {
            return unavailable('В шаблоне некорректно настроена область ФИО.');
        }

        const field = template.fields[0];

        const hasLibraryFont = availableFonts.some((font) => font.family === field.fontName && font.style === field.fontStyle);

        if (!field.fontFilePath && !hasLibraryFont) {
            return unavailable('В шаблоне не настроен шрифт с поддержкой кириллицы.');
        }

        if (!user?.lastName?.trim() || !user.firstName?.trim()) {
            return unavailable('Заполните фамилию и имя в профиле.');
        }

        return {
            canDownload: true,
            status: 'available',
            message: 'Сертификат готов к получению.',
        };
    }

    private getFieldBox(
        field: FieldRecord,
        pageWidth: number,
        pageHeight: number,
    ): {
        left: number;
        top: number;
        width: number;
        height: number;
    } {
        const x = Number(field.x);
        const y = Number(field.y);
        const maxWidth = Number(field.maxWidth);
        const fieldHeight = Number(field.fieldHeight);

        if (![x, y, maxWidth, fieldHeight].every(Number.isFinite) || maxWidth <= 0 || fieldHeight <= 0) {
            throw new BadRequestException('В настройках шаблона некорректно указана область ФИО. Проверьте её размер и положение.');
        }

        const toPoints = (value: number, axisSize: number): number => {
            if (field.unit === 'mm') {
                return (value * 72) / 25.4;
            }

            if (field.unit === 'pt') {
                return value;
            }

            return (value / 100) * axisSize;
        };

        const left = toPoints(x, pageWidth);
        const top = pageHeight - toPoints(y, pageHeight);
        const width = toPoints(maxWidth, pageWidth);
        const height = toPoints(fieldHeight, pageHeight);

        if (left < 0 || top > pageHeight || left + width > pageWidth + 0.5 || top - height < -0.5) {
            throw new BadRequestException('Область ФИО выходит за границы PDF-страницы. Исправьте положение в редакторе сертификата.');
        }

        return {
            left,
            top,
            width,
            height,
        };
    }

    private parseHexColor(value: string) {
        const match = /^#?([0-9a-f]{6})$/i.exec(value || '');

        if (!match) {
            throw new BadRequestException('В шаблоне указан некорректный цвет ФИО.');
        }

        const hex = match[1];

        return rgb(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255);
    }
}
