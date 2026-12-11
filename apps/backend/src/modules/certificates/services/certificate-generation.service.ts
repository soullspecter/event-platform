
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
    degrees,
    PDFDocument,
    PDFFont,
    rgb,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { In, Repository } from 'typeorm';

import { Certificate } from '../entities/certificate.entity';
import { CertificateTemplate } from '../entities/certificate-template.entity';
import { Registration } from '../../registrations/entities/registration.entity';
import { Event } from '../../events-module/events/entity/event.entity';
import { User } from '../../users/entity/user.entity';
import { CertificatesStorageService } from '../certificates-storage.service';
import { FioLayoutService } from './fio-layout.service';
import type { FioLayoutResult } from './fio-layout.service';
import { CertificateFontService } from './certificate-font.service';

export type GeneratedCertificate = {
    buffer: Buffer;
    fileName: string;
};

@Injectable()
export class CertificateGenerationService {
    private readonly timeZone = 'Asia/Yekaterinburg';

    constructor(
        @InjectRepository(Certificate)
        private readonly certificatesRepository: Repository<Certificate>,
        @InjectRepository(CertificateTemplate)
        private readonly templatesRepository: Repository<CertificateTemplate>,
        @InjectRepository(Registration)
        private readonly registrationsRepository: Repository<Registration>,
        @InjectRepository(Event)
        private readonly eventsRepository: Repository<Event>,
        @InjectRepository(User)
        private readonly usersRepository: Repository<User>,
        private readonly storage: CertificatesStorageService,
        private readonly fioLayout: FioLayoutService,
        private readonly fontLibrary: CertificateFontService,
    ) {}

    /**
     * Создаёт персональный сертификат для текущего пользователя.
     * Шаблон определяется исключительно по eventId: пользователь ничего не выбирает.
     * PDF пересобирается при каждом запросе, поэтому ФИО всегда актуально из профиля.
     *
     * ВРЕМЕННЫЙ ТЕСТОВЫЙ РЕЖИМ:
     * проверки публикации и дат мероприятия отключены.
     */
    async generateForUser(
        eventId: number,
        userId: number,
    ): Promise<GeneratedCertificate> {
        const event = await this.eventsRepository.findOne({
            where: { eventId },
        });

        if (!event) {
            throw new NotFoundException('Мероприятие не найдено.');
        }

        // Проверка event.status === 'published' временно отключена.

        const registration = await this.registrationsRepository.findOne({
            where: { eventId, userId },
            select: {
                registrationId: true,
                eventId: true,
                userId: true,
            },
        });

        if (!registration) {
            throw new ForbiddenException(
                'Получить сертификат могут только зарегистрированные участники мероприятия.',
            );
        }

        // Проверки event.endDate и даты окончания мероприятия временно отключены.

        const templates = await this.templatesRepository.find({
            where: { eventId },
            relations: { fields: true },
            order: { templateId: 'ASC' },
        });

        if (templates.length === 0) {
            throw new NotFoundException(
                'Администратор ещё не загрузил шаблон сертификата.',
            );
        }

        if (templates.length > 1) {
            throw new ConflictException(
                'У мероприятия обнаружено несколько шаблонов сертификата. Администратору необходимо оставить один.',
            );
        }

        const template = templates[0];

        // Проверка template.issuanceStartsAt временно отключена.

        if (!template.pdfFilePath) {
            throw new ConflictException(
                'У шаблона отсутствует PDF-файл.',
            );
        }

        if (!template.fields?.length) {
            throw new ConflictException(
                'Администратор не настроил область ФИО в шаблоне.',
            );
        }

        if (template.fields.length !== 1) {
            throw new ConflictException(
                'Для текущего генератора требуется одна область ФИО в шаблоне.',
            );
        }

        const user = await this.usersRepository.findOne({
            where: { userId },
        });

        if (!user) {
            throw new NotFoundException('Пользователь не найден.');
        }

        if (!user.lastName?.trim() || !user.firstName?.trim()) {
            throw new BadRequestException(
                'Заполните фамилию и имя в профиле, прежде чем получать сертификат.',
            );
        }

        const field = template.fields[0];

        // Сначала используем пользовательский файл.
        // Если его нет — ищем выбранный шрифт в библиотеке.
        let fontPath = field.fontFilePath;
        let isLibraryFont = false;

        if (!fontPath) {
            const libraryFont = await this.fontLibrary.findByFamilyAndStyle(
                field.fontName,
                field.fontStyle || 'normal',
            );

            fontPath = libraryFont.storagePath;
            isLibraryFont = true;
        }

        const [templateBytes, fontBytes] = await Promise.all([
            this.storage.download(template.pdfFilePath, 'template'),
            this.storage.download(fontPath, 'font'),
        ]);

        const pdf = await PDFDocument.load(templateBytes);
        const pages = pdf.getPages();

        if (pages.length !== 1) {
            throw new BadRequestException(
                'Шаблон сертификата должен состоять из одной страницы PDF.',
            );
        }

        pdf.registerFontkit(fontkit);

        let font: PDFFont;

        try {
            font = await pdf.embedFont(fontBytes, { subset: true });
        } catch {
            throw new BadRequestException(
                'Не удалось прочитать загруженный шрифт. Загрузите корректный TTF или OTF-файл.',
            );
        }

        const page = pages[0];
        const pageSize = page.getSize();
        const box = this.getFieldBox(
            field,
            pageSize.width,
            pageSize.height,
        );

        const preferredFontSize = Number(field.fontSize);
        const minFontSize = Math.min(
            preferredFontSize,
            Math.max(6, Math.min(12, preferredFontSize * 0.55)),
        );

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
        } catch (error) {
            throw new BadRequestException(
                error instanceof Error
                    ? error.message
                    : 'Не удалось разместить ФИО в области сертификата.',
            );
        }

        const color = this.parseHexColor(field.fontColor);

        const firstBaseline =
            box.top -
            (box.height - layout.totalHeight) / 2 -
            layout.fontSize;

        layout.lines.forEach((line, index) => {
            const textWidth = font.widthOfTextAtSize(
                line,
                layout.fontSize,
            );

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
                xSkew: degrees(
                    !isLibraryFont &&
                    field.fontStyle?.includes('italic')
                        ? -10
                        : 0,
                ),
            };

            // Для пользовательских шрифтов сохраняем прежнюю
            // имитацию bold повторным наложением глифов.
            // Библиотечные шрифты уже содержат настоящее начертание.
            if (
                !isLibraryFont &&
                field.fontStyle?.includes('bold')
            ) {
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

        // Персональный PDF хранится в отдельном закрытом bucket.
        const objectPath =
            await this.storage.uploadGeneratedPdf(generatedBuffer);

        const existing = await this.certificatesRepository.findOne({
            where: { userId, templateId: template.templateId },
        });

        const certificate = this.certificatesRepository.create({
            certificateId: existing?.certificateId,
            eventId,
            userId,
            templateId: template.templateId,
            filePath: objectPath,
        });

        await this.certificatesRepository.save(certificate);

        return {
            buffer: generatedBuffer,
            fileName: `certificate-event-${eventId}.pdf`,
        };
    }

    async getMyCertificates(userId: number) {
        const [registrations, user] = await Promise.all([
            this.registrationsRepository.find({
                where: { userId },
                relations: { event: true },
            }),
            this.usersRepository.findOne({
                where: { userId },
            }),
        ]);

        if (registrations.length === 0) {
            return [];
        }

        const eventIds = registrations
            .map((registration) => registration.event?.eventId)
            .filter(
                (id): id is number => typeof id === 'number',
            );

        if (eventIds.length === 0) {
            return [];
        }

        const templates = await this.templatesRepository.find({
            where: { eventId: In(eventIds) },
            relations: { fields: true },
        });

        const availableFonts = await this.fontLibrary.findAll();

        const templatesByEvent = new Map<
            number,
            CertificateTemplate[]
        >();

        for (const template of templates) {
            const list =
                templatesByEvent.get(template.eventId) ?? [];

            list.push(template);
            templatesByEvent.set(template.eventId, list);
        }

        return registrations
            .filter((registration) => Boolean(registration.event))
            .map((registration) => {
                const event = registration.event!;
                const eventTemplates =
                    templatesByEvent.get(event.eventId) ?? [];

                const availability = this.getCertificateAvailability(
                    event,
                    eventTemplates,
                    user,
                    availableFonts,
                );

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

    private getCertificateAvailability(
        event: Event,
        templates: CertificateTemplate[],
        user: User | null,
        availableFonts: Array<{
            family: string;
            style: string;
        }>,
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

        // Проверка статуса публикации временно отключена.
        // Проверка даты окончания мероприятия временно отключена.
        // Проверка даты начала выдачи сертификатов временно отключена.

        if (templates.length === 0) {
            return unavailable(
                'Организатор ещё не загрузил шаблон сертификата.',
            );
        }

        if (templates.length > 1) {
            return unavailable(
                'У мероприятия обнаружено несколько шаблонов сертификата.',
            );
        }

        const template = templates[0];

        if (!template.pdfFilePath) {
            return unavailable(
                'У шаблона отсутствует PDF-файл.',
            );
        }

        if (!template.fields?.length) {
            return unavailable(
                'Организатор ещё не настроил область ФИО.',
            );
        }

        if (template.fields.length !== 1) {
            return unavailable(
                'В шаблоне некорректно настроена область ФИО.',
            );
        }

        const field = template.fields[0];

        const hasLibraryFont = availableFonts.some(
            (font) =>
                font.family === field.fontName &&
                font.style === (field.fontStyle || 'normal'),
        );

        if (!field.fontFilePath && !hasLibraryFont) {
            return unavailable(
                'В шаблоне не настроен шрифт с поддержкой кириллицы.',
            );
        }

        if (!user?.lastName?.trim() || !user?.firstName?.trim()) {
            return unavailable(
                'Заполните фамилию и имя в профиле.',
            );
        }

        return {
            canDownload: true,
            status: 'available',
            message: 'Сертификат готов к получению.',
        };
    }

    private getFieldBox(
        field: CertificateTemplate['fields'][number],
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

        if (
            ![x, y, maxWidth, fieldHeight].every(Number.isFinite) ||
            maxWidth <= 0 ||
            fieldHeight <= 0
        ) {
            throw new BadRequestException(
                'В настройках шаблона некорректно указана область ФИО. Проверьте её размер и положение.',
            );
        }

        const toPoints = (
            value: number,
            axisSize: number,
        ): number => {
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

        if (
            left < 0 ||
            top > pageHeight ||
            left + width > pageWidth + 0.5 ||
            top - height < -0.5
        ) {
            throw new BadRequestException(
                'Область ФИО выходит за границы PDF-страницы. Исправьте положение в редакторе сертификата.',
            );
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
            throw new BadRequestException(
                'В шаблоне указан некорректный цвет ФИО.',
            );
        }

        const hex = match[1];

        return rgb(
            parseInt(hex.slice(0, 2), 16) / 255,
            parseInt(hex.slice(2, 4), 16) / 255,
            parseInt(hex.slice(4, 6), 16) / 255,
        );
    }

    private getDateInYekaterinburg(): string {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: this.timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).formatToParts(new Date());

        const values = Object.fromEntries(
            parts.map((part) => [part.type, part.value]),
        );

        return `${values.year}-${values.month}-${values.day}`;
    }
}
