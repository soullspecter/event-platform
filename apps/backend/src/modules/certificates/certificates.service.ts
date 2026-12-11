import { BadRequestException, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../config/database.service';
import { certificateTemplateFields, certificateTemplates } from '../../../drizzle/schema';
import { SaveCertificateTemplateDto } from './dto/save-event-certificates.dto';

type CertificateTemplateRecord = typeof certificateTemplates.$inferSelect;
type CertificateFieldRecord = typeof certificateTemplateFields.$inferSelect;

export type CertificateTemplateWithFields = CertificateTemplateRecord & {
    fields: CertificateFieldRecord[];
};

@Injectable()
export class CertificatesService {
    constructor(private readonly database: DatabaseService) {}

    async replaceForEvent(tx: DrizzleExecutor, eventId: number, items: SaveCertificateTemplateDto[]): Promise<void> {
        if (items.length > 1) {
            throw new BadRequestException('Для одного мероприятия можно сохранить только один шаблон сертификата.');
        }

        const existing = await tx.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, eventId));

        const incomingIds = new Set(items.map((item) => item.templateId).filter((id): id is number => id !== undefined));

        for (const item of items) {
            if (!item.fields?.length) {
                throw new BadRequestException('Для шаблона необходимо настроить область ФИО.');
            }

            if (item.templateId !== undefined && !existing.some((row) => row.templateId === item.templateId)) {
                throw new BadRequestException(`Шаблон сертификата ${item.templateId} не принадлежит этому мероприятию.`);
            }
        }

        const removedIds = existing.map((row) => row.templateId).filter((id) => !incomingIds.has(id));

        if (removedIds.length > 0) {
            await tx.delete(certificateTemplateFields).where(inArray(certificateTemplateFields.templateId, removedIds));

            await tx.delete(certificateTemplates).where(and(eq(certificateTemplates.eventId, eventId), inArray(certificateTemplates.templateId, removedIds)));
        }

        for (const item of items) {
            const templateValues = {
                eventId,
                name: item.name.trim(),
                kind: 'participant',
                pdfFilePath: item.pdfFilePath,
                pageWidth: String(item.pageWidth),
                pageHeight: String(item.pageHeight),
                previewPath: item.previewPath ?? null,
                issuanceStartsAt: item.issuanceStartsAt ? this.parseYekaterinburgDateTime(item.issuanceStartsAt) : null,
            };

            let templateId: number;

            if (item.templateId !== undefined) {
                const [updated] = await tx
                    .update(certificateTemplates)
                    .set(templateValues)
                    .where(and(eq(certificateTemplates.eventId, eventId), eq(certificateTemplates.templateId, item.templateId)))
                    .returning({
                        templateId: certificateTemplates.templateId,
                    });

                if (!updated) {
                    throw new BadRequestException(`Шаблон сертификата ${item.templateId} не принадлежит этому мероприятию.`);
                }

                templateId = updated.templateId;
            } else {
                const [created] = await tx.insert(certificateTemplates).values(templateValues).returning({
                    templateId: certificateTemplates.templateId,
                });

                if (!created) {
                    throw new BadRequestException('Не удалось сохранить шаблон сертификата.');
                }

                templateId = created.templateId;
            }

            await tx.delete(certificateTemplateFields).where(eq(certificateTemplateFields.templateId, templateId));

            await tx.insert(certificateTemplateFields).values(
                item.fields.map((field) => ({
                    templateId,
                    x: String(field.x),
                    y: String(field.y),
                    unit: field.unit || 'percent',
                    textTemplate: field.textTemplate || '{last_name} {first_name} {middle_name}',
                    fontName: field.fontName || 'Arial',
                    fontSize: String(field.fontSize ?? 24),
                    fontStyle: field.fontStyle || 'normal',
                    fontColor: field.fontColor || '#000000',
                    maxWidth: field.maxWidth == null ? null : String(field.maxWidth),
                    fieldHeight: field.fieldHeight == null ? null : String(field.fieldHeight),
                    lineWrap: field.lineWrap ?? true,
                    lineHeight: String(field.lineHeight ?? 1.2),
                    textAlign: field.textAlign || 'center',
                    fontFilePath: field.fontFilePath || null,
                })),
            );
        }
    }

    async findForEvent(eventId: number, executor: DrizzleExecutor = this.database.db): Promise<CertificateTemplateWithFields[]> {
        const templates = await executor.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, eventId)).orderBy(asc(certificateTemplates.templateId));

        if (templates.length === 0) {
            return [];
        }

        const templateIds = templates.map((template) => template.templateId);

        const fields = await executor.select().from(certificateTemplateFields).where(inArray(certificateTemplateFields.templateId, templateIds)).orderBy(asc(certificateTemplateFields.fieldId));

        const fieldsByTemplate = new Map<number, CertificateFieldRecord[]>();

        for (const field of fields) {
            const current = fieldsByTemplate.get(field.templateId) ?? [];

            current.push(field);
            fieldsByTemplate.set(field.templateId, current);
        }

        return templates.map((template) => ({
            ...template,
            fields: fieldsByTemplate.get(template.templateId) ?? [],
        }));
    }

    private parseYekaterinburgDateTime(value: string): Date {
        if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) {
            const parsed = new Date(value);

            if (Number.isNaN(parsed.getTime())) {
                throw new BadRequestException('Некорректное время начала выдачи сертификата.');
            }

            return parsed;
        }

        const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);

        if (!match) {
            throw new BadRequestException('Некорректное время начала выдачи сертификата.');
        }

        const [, year, month, day, hour, minute, second = '0'] = match;

        const y = Number(year);
        const m = Number(month);
        const d = Number(day);
        const h = Number(hour);
        const min = Number(minute);
        const sec = Number(second);

        const check = new Date(Date.UTC(y, m - 1, d, h, min, sec));

        if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d || h > 23 || min > 59 || sec > 59) {
            throw new BadRequestException('Некорректное время начала выдачи сертификата.');
        }

        // Екатеринбург — UTC+05:00.
        return new Date(Date.UTC(y, m - 1, d, h - 5, min, sec));
    }
}
