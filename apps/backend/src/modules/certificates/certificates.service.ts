import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { CertificateTemplate } from './entities/certificate-template.entity';
import { CertificateTemplateField } from './entities/certificate-template-field.entity';
import { SaveCertificateTemplateDto } from './dto/save-event-certificates.dto';

@Injectable()
export class CertificatesService {
    async replaceForEvent(
        manager: EntityManager,
        eventId: number,
        items: SaveCertificateTemplateDto[],
    ): Promise<void> {
        // По требованиям проекта на одно мероприятие назначается ровно один шаблон.
        if (items.length > 1) {
            throw new BadRequestException(
                'Для одного мероприятия можно сохранить только один шаблон сертификата.',
            );
        }

        const templateRepo = manager.getRepository(CertificateTemplate);
        const fieldRepo = manager.getRepository(CertificateTemplateField);

        const existing = await templateRepo.find({
            where: { eventId },
            relations: { fields: true },
        });
        const existingIds = new Set(existing.map((item) => item.templateId));
        const incomingIds = new Set(
            items.filter((item) => item.templateId).map((item) => item.templateId),
        );

        const removedIds = [...existingIds].filter((id) => !incomingIds.has(id));
        if (removedIds.length) {
            await templateRepo.delete({ eventId, templateId: In(removedIds) });
        }

        for (const item of items) {
            if (!item.fields?.length) {
                throw new BadRequestException(
                    'Для шаблона необходимо настроить область ФИО.',
                );
            }

            let template: CertificateTemplate;
            if (item.templateId) {
                const found = existing.find((row) => row.templateId === item.templateId);
                if (!found) {
                    throw new BadRequestException(
                        `Шаблон сертификата ${item.templateId} не принадлежит этому мероприятию.`,
                    );
                }
                template = found;
            } else {
                template = templateRepo.create({ eventId });
            }

            template.eventId = eventId;
            template.name = item.name.trim();
            template.kind = 'participant';
            template.pdfFilePath = item.pdfFilePath;
            template.pageWidth = String(item.pageWidth);
            template.pageHeight = String(item.pageHeight);
            template.previewPath = item.previewPath ?? null;
            template.issuanceStartsAt = item.issuanceStartsAt
                ? this.parseYekaterinburgDateTime(item.issuanceStartsAt)
                : null;

            const savedTemplate = await templateRepo.save(template);
            await fieldRepo.delete({ templateId: savedTemplate.templateId });

            const fields = item.fields.map((field) =>
                fieldRepo.create({
                    templateId: savedTemplate.templateId,
                    x: String(field.x),
                    y: String(field.y),
                    unit: field.unit || 'percent',
                    textTemplate:
                        field.textTemplate || '{last_name} {first_name} {middle_name}',
                    fontName: field.fontName || 'Arial',
                    fontSize: String(field.fontSize ?? 24),
                    fontStyle: field.fontStyle || 'normal',
                    fontColor: field.fontColor || '#000000',
                    maxWidth: field.maxWidth == null ? null : String(field.maxWidth),
                    fieldHeight:
                        field.fieldHeight == null ? null : String(field.fieldHeight),
                    lineWrap: field.lineWrap ?? true,
                    lineHeight: String(field.lineHeight ?? 1.2),
                    textAlign: field.textAlign || 'center',
                    fontFilePath: field.fontFilePath || null,
                }),
            );
            await fieldRepo.save(fields);
        }
    }

    /**
     * datetime-local из редактора задаётся во времени Екатеринбурга (UTC+05:00),
     * но не содержит часовой пояс. Преобразуем его в абсолютный момент времени.
     */
    private parseYekaterinburgDateTime(value: string): Date {
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) {
        const parsed = new Date(value);

        if (Number.isNaN(parsed.getTime())) {
            throw new BadRequestException(
                'Некорректное время начала выдачи сертификата.',
            );
        }

        return parsed;
    }

    const match =
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);

    if (!match) {
        throw new BadRequestException(
            'Некорректное время начала выдачи сертификата.',
        );
    }

    const [, year, month, day, hour, minute, second = '0'] = match;

    const y = Number(year);
    const m = Number(month);
    const d = Number(day);
    const h = Number(hour);
    const min = Number(minute);
    const sec = Number(second);

    // Проверяем календарную дату и время, чтобы Date.UTC
    // не нормализовал некорректные значения автоматически.
    const check = new Date(Date.UTC(y, m - 1, d, h, min, sec));

    if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() !== m - 1 ||
        check.getUTCDate() !== d ||
        h > 23 ||
        min > 59 ||
        sec > 59
    ) {
        throw new BadRequestException(
            'Некорректное время начала выдачи сертификата.',
        );
    }

    // Екатеринбург — UTC+05:00.
    return new Date(Date.UTC(y, m - 1, d, h - 5, min, sec));
}
 async findForEvent(manager: EntityManager, eventId: number) {
        return manager.getRepository(CertificateTemplate).find({
            where: { eventId },
            relations: { fields: true },
            order: { templateId: 'ASC' },
        });
    }
}
