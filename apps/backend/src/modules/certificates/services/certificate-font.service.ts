
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CertificateFont } from '../entities/certificate-font.entity';
import { CertificatesStorageService } from '../certificates-storage.service';

@Injectable()
export class CertificateFontService {
    constructor(
        @InjectRepository(CertificateFont)
        private readonly fontRepository: Repository<CertificateFont>,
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

    const results = [];

    for (const font of fonts) {
        const uploaded = await this.storage.uploadBuiltinFont(
            font.fileName,
            `https://raw.githubusercontent.com/google/fonts/main/ofl/${font.source}`,
        );

        await this.fontRepository.upsert(
            {
                family: font.family,
                style: font.style,
                displayName: font.displayName,
                storagePath: uploaded.path,
                isBuiltin: true,
                isActive: true,
            },
            ['family', 'style'],
        );

        results.push(font.displayName);
    }

    return {
        message: 'Библиотека шрифтов заполнена.',
        count: results.length,
        fonts: results,
    };
}

    async findAll() {
        const fonts = await this.fontRepository.find({
            where: { isActive: true },
            order: {
                family: 'ASC',
                style: 'ASC',
            },
        });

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

    async findByFamilyAndStyle(
        family: string,
        style: string,
    ): Promise<CertificateFont> {
        const font = await this.fontRepository.findOne({
            where: {
                family,
                style: style as CertificateFont['style'],
                isActive: true,
            },
        });

        if (!font) {
            throw new NotFoundException(
                `Шрифт ${family} (${style}) не найден в библиотеке.`,
            );
        }

        return font;
    }
}
