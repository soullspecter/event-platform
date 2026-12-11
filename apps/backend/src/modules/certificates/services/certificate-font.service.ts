import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';

import { DatabaseService } from '../../../config/database.service';
import { certificateFontLibrary } from '../../../../drizzle/schema';
import { CertificatesStorageService } from '../certificates-storage.service';

type CertificateFontRecord = typeof certificateFontLibrary.$inferSelect;

@Injectable()
export class CertificateFontService {
    constructor(
        private readonly database: DatabaseService,
        private readonly storage: CertificatesStorageService,
    ) {}

    async seedBuiltinFonts() {
        const fonts = [
            {
                family: 'Lato',
                style: 'normal',
                displayName: 'Lato Regular',
                fileName: 'Lato-Regular.ttf',
                source: 'lato/Lato-Regular.ttf',
            },
            {
                family: 'Lato',
                style: 'bold',
                displayName: 'Lato Bold',
                fileName: 'Lato-Bold.ttf',
                source: 'lato/Lato-Bold.ttf',
            },
            {
                family: 'Lato',
                style: 'italic',
                displayName: 'Lato Italic',
                fileName: 'Lato-Italic.ttf',
                source: 'lato/Lato-Italic.ttf',
            },
            {
                family: 'Lato',
                style: 'bold_italic',
                displayName: 'Lato Bold Italic',
                fileName: 'Lato-BoldItalic.ttf',
                source: 'lato/Lato-BoldItalic.ttf',
            },
            {
                family: 'PT Sans',
                style: 'normal',
                displayName: 'PT Sans Regular',
                fileName: 'PT_Sans-Web-Regular.ttf',
                source: 'ptsans/PT_Sans-Web-Regular.ttf',
            },
            {
                family: 'PT Sans',
                style: 'bold',
                displayName: 'PT Sans Bold',
                fileName: 'PT_Sans-Web-Bold.ttf',
                source: 'ptsans/PT_Sans-Web-Bold.ttf',
            },
            {
                family: 'PT Sans',
                style: 'italic',
                displayName: 'PT Sans Italic',
                fileName: 'PT_Sans-Web-Italic.ttf',
                source: 'ptsans/PT_Sans-Web-Italic.ttf',
            },
            {
                family: 'PT Sans',
                style: 'bold_italic',
                displayName: 'PT Sans Bold Italic',
                fileName: 'PT_Sans-Web-BoldItalic.ttf',
                source: 'ptsans/PT_Sans-Web-BoldItalic.ttf',
            },
            {
                family: 'PT Serif',
                style: 'normal',
                displayName: 'PT Serif Regular',
                fileName: 'PT_Serif-Web-Regular.ttf',
                source: 'ptserif/PT_Serif-Web-Regular.ttf',
            },
            {
                family: 'PT Serif',
                style: 'bold',
                displayName: 'PT Serif Bold',
                fileName: 'PT_Serif-Web-Bold.ttf',
                source: 'ptserif/PT_Serif-Web-Bold.ttf',
            },
            {
                family: 'PT Serif',
                style: 'italic',
                displayName: 'PT Serif Italic',
                fileName: 'PT_Serif-Web-Italic.ttf',
                source: 'ptserif/PT_Serif-Web-Italic.ttf',
            },
            {
                family: 'PT Serif',
                style: 'bold_italic',
                displayName: 'PT Serif Bold Italic',
                fileName: 'PT_Serif-Web-BoldItalic.ttf',
                source: 'ptserif/PT_Serif-Web-BoldItalic.ttf',
            },
        ] as const;

        const results: string[] = [];

        for (const font of fonts) {
            const uploaded = await this.storage.uploadBuiltinFont(font.fileName, `https://raw.githubusercontent.com/google/fonts/main/ofl/${font.source}`);

            await this.database.db
                .insert(certificateFontLibrary)
                .values({
                    family: font.family,
                    style: font.style,
                    displayName: font.displayName,
                    storagePath: uploaded.path,
                    isBuiltin: true,
                    isActive: true,
                })
                .onConflictDoUpdate({
                    target: [certificateFontLibrary.family, certificateFontLibrary.style],
                    set: {
                        displayName: font.displayName,
                        storagePath: uploaded.path,
                        isBuiltin: true,
                        isActive: true,
                    },
                });

            results.push(font.displayName);
        }

        return {
            message: 'Библиотека шрифтов заполнена.',
            count: results.length,
            fonts: results,
        };
    }

    async findAll() {
        const fonts = await this.database.db
            .select()
            .from(certificateFontLibrary)
            .where(eq(certificateFontLibrary.isActive, true))
            .orderBy(asc(certificateFontLibrary.family), asc(certificateFontLibrary.style));

        return Promise.all(
            fonts.map(async (font) => ({
                fontId: font.fontId,
                family: font.family,
                style: font.style,
                displayName: font.displayName,
                storagePath: font.storagePath,
                publicUrl: await this.storage.getPublicFontUrl(font.storagePath),
                isBuiltin: font.isBuiltin,
            })),
        );
    }

    async findByFamilyAndStyle(family: string, style: string): Promise<CertificateFontRecord> {
        const [font] = await this.database.db
            .select()
            .from(certificateFontLibrary)
            .where(and(eq(certificateFontLibrary.family, family), eq(certificateFontLibrary.style, style), eq(certificateFontLibrary.isActive, true)))
            .limit(1);

        if (!font) {
            throw new NotFoundException(`Шрифт ${family} (${style}) не найден в библиотеке.`);
        }

        return font;
    }
}
