
import {
    BadRequestException,
    Injectable,
    InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

type UploadResult = {
    path: string;
    publicUrl: string;
    fileName: string;
};

@Injectable()
export class CertificatesStorageService {
    constructor(private readonly config: ConfigService) {}

    async upload(
        fileName: string,
        category: 'template' | 'font',
        contentType: string,
        base64: string,
    ): Promise<UploadResult> {
        const buffer = Buffer.from(base64, 'base64');

        if (!buffer.length) {
            throw new BadRequestException('Файл пустой или повреждён');
        }

        if (buffer.length > 20 * 1024 * 1024) {
            throw new BadRequestException('Максимальный размер файла — 20 МБ');
        }

        const ext = (fileName.split('.').pop() || '').toLowerCase();
        const allowed = category === 'template' ? ['pdf'] : ['ttf', 'otf'];

        if (!allowed.includes(ext)) {
            throw new BadRequestException(
                category === 'template'
                    ? 'В хранилище шаблонов принимается только PDF.'
                    : 'Поддерживаются только TTF и OTF.',
            );
        }

        const bucket = this.config.get<string>(
            'SUPABASE_CERTIFICATES_BUCKET',
            'certificates',
        );

        const safeName = `${randomUUID()}.${ext}`;
        const objectPath = `${category}/${safeName}`;

        await this.uploadToBucket(
            bucket,
            objectPath,
            contentType,
            buffer,
            false,
        );

        const supabaseUrl = this.getSupabaseUrl();
        const publicUrl =
            `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;

        return {
            path: objectPath,
            publicUrl,
            fileName: safeName,
        };
    }

    /**
     * Загружает встроенный шрифт из официального репозитория Google Fonts
     * в папку font/library внутри Supabase Storage.
     */
    async uploadBuiltinFont(
        fileName: string,
        sourceUrl: string,
    ): Promise<UploadResult> {
        const allowedNames = [
            'Lato-Regular.ttf',
            'Lato-Bold.ttf',
            'Lato-Italic.ttf',
            'Lato-BoldItalic.ttf',
            'PT_Sans-Web-Regular.ttf',
            'PT_Sans-Web-Bold.ttf',
            'PT_Sans-Web-Italic.ttf',
            'PT_Sans-Web-BoldItalic.ttf',
            'PT_Serif-Web-Regular.ttf',
            'PT_Serif-Web-Bold.ttf',
            'PT_Serif-Web-Italic.ttf',
            'PT_Serif-Web-BoldItalic.ttf',
        ];

        if (!allowedNames.includes(fileName)) {
            throw new BadRequestException(
                'Недопустимое имя встроенного шрифта.',
            );
        }

        let url: URL;

        try {
            url = new URL(sourceUrl);
        } catch {
            throw new BadRequestException(
                'Некорректный адрес источника шрифта.',
            );
        }

        if (
            url.hostname !== 'raw.githubusercontent.com' ||
            !url.pathname.startsWith('/google/fonts/main/ofl/')
        ) {
            throw new BadRequestException(
                'Недопустимый источник шрифта.',
            );
        }

        const response = await fetch(url);

        if (!response.ok) {
            throw new InternalServerErrorException(
                `Не удалось скачать шрифт ${fileName}.`,
            );
        }

        const buffer = Buffer.from(await response.arrayBuffer());

        if (!buffer.length || buffer.length > 20 * 1024 * 1024) {
            throw new BadRequestException(
                'Некорректный размер файла шрифта.',
            );
        }

        const bucket = this.config.get<string>(
            'SUPABASE_CERTIFICATES_BUCKET',
            'certificates',
        );

        const objectPath = `font/library/${fileName}`;

        await this.uploadToBucket(
            bucket,
            objectPath,
            'font/ttf',
            buffer,
            true,
        );

        return {
            path: objectPath,
            publicUrl: await this.getPublicFontUrl(objectPath),
            fileName,
        };
    }

    async getPublicFontUrl(objectPath: string): Promise<string> {
        if (!objectPath || !objectPath.startsWith('font/')) {
            throw new BadRequestException('Некорректный путь к шрифту.');
        }

        const bucket = this.config.get<string>(
            'SUPABASE_CERTIFICATES_BUCKET',
            'certificates',
        );

        const supabaseUrl = this.getSupabaseUrl();

        const encodedPath = objectPath
            .split('/')
            .map(encodeURIComponent)
            .join('/');

        return `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
    }

    /**
     * Загружает персональный PDF в отдельный закрытый bucket.
     * Публичная ссылка на персональный сертификат не создаётся.
     */
    async uploadGeneratedPdf(buffer: Buffer): Promise<string> {
        const bucket = this.config.get<string>(
            'SUPABASE_PARTICIPANT_CERTIFICATES_BUCKET',
            'participant-certificates',
        );

        const objectPath = `issued/${randomUUID()}.pdf`;

        await this.uploadToBucket(
            bucket,
            objectPath,
            'application/pdf',
            buffer,
            false,
        );

        return objectPath;
    }

    /**
     * Читает шаблон/шрифт по сохранённому пути или старой публичной ссылке.
     * Скачивание выполняется сервером с service role key.
     */
    async download(
        pathOrUrl: string,
        category: 'template' | 'font',
    ): Promise<Buffer> {
        if (!pathOrUrl) {
            throw new BadRequestException(
                'Не указан путь к файлу сертификата.',
            );
        }

        const bucket = this.config.get<string>(
            'SUPABASE_CERTIFICATES_BUCKET',
            'certificates',
        );

        const objectPath = this.extractObjectPath(
            pathOrUrl,
            bucket,
            category,
        );

        return this.downloadFromBucket(bucket, objectPath);
    }

    async downloadGeneratedPdf(objectPath: string): Promise<Buffer> {
        const bucket = this.config.get<string>(
            'SUPABASE_PARTICIPANT_CERTIFICATES_BUCKET',
            'participant-certificates',
        );

        return this.downloadFromBucket(bucket, objectPath);
    }

    private async uploadToBucket(
        bucket: string,
        objectPath: string,
        contentType: string,
        buffer: Buffer,
        upsert: boolean,
    ): Promise<void> {
        const supabaseUrl = this.getSupabaseUrl();
        const serviceKey = this.getServiceKey();

        const encodedPath = objectPath
            .split('/')
            .map(encodeURIComponent)
            .join('/');

        const endpoint =
            `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${serviceKey}`,
                apikey: serviceKey,
                'Content-Type': contentType,
                'x-upsert': String(upsert),
            },
            body: buffer as unknown as BodyInit,
        });

        if (!response.ok) {
            const detail = await response.text();

            throw new InternalServerErrorException(
                `Не удалось загрузить файл в Supabase Storage: ${detail}`,
            );
        }
    }

    private async downloadFromBucket(
        bucket: string,
        objectPath: string,
    ): Promise<Buffer> {
        const supabaseUrl = this.getSupabaseUrl();
        const serviceKey = this.getServiceKey();

        const encodedPath = objectPath
            .split('/')
            .map(encodeURIComponent)
            .join('/');

        const endpoint =
            `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

        const response = await fetch(endpoint, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${serviceKey}`,
                apikey: serviceKey,
            },
        });

        if (!response.ok) {
            const detail = await response.text();

            throw new InternalServerErrorException(
                `Не удалось скачать файл из Supabase Storage: ${detail}`,
            );
        }

        return Buffer.from(await response.arrayBuffer());
    }

    private extractObjectPath(
        pathOrUrl: string,
        bucket: string,
        category: 'template' | 'font',
    ): string {
        if (!/^https?:\/\//i.test(pathOrUrl)) {
            const objectPath = pathOrUrl.replace(/^\/+/, '');

            if (!objectPath.startsWith(`${category}/`)) {
                throw new BadRequestException(
                    'Путь к файлу имеет неверную категорию.',
                );
            }

            return objectPath;
        }

        let url: URL;

        try {
            url = new URL(pathOrUrl);
        } catch {
            throw new BadRequestException(
                'Некорректный адрес файла шаблона.',
            );
        }

        const marker = `/object/public/${bucket}/`;
        const index = url.pathname.indexOf(marker);

        if (index < 0) {
            throw new BadRequestException(
                'Ссылка на шаблон или шрифт не относится к настроенному Supabase bucket.',
            );
        }

        const objectPath = decodeURIComponent(
            url.pathname.slice(index + marker.length),
        );

        if (!objectPath.startsWith(`${category}/`)) {
            throw new BadRequestException(
                'Путь к файлу имеет неверную категорию.',
            );
        }

        return objectPath;
    }

    private getSupabaseUrl(): string {
        const value = this.config.get<string>('SUPABASE_URL');

        if (!value) {
            throw new InternalServerErrorException(
                'Не настроен SUPABASE_URL.',
            );
        }

        return value.replace(/\/+$/, '');
    }

    private getServiceKey(): string {
        const value = this.config.get<string>(
            'SUPABASE_SERVICE_ROLE_KEY',
        );

        if (!value) {
            throw new InternalServerErrorException(
                'Не настроен SUPABASE_SERVICE_ROLE_KEY.',
            );
        }

        return value;
    }
}
