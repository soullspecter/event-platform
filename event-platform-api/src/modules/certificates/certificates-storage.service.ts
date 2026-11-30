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

        const bucket = this.config.get<string>('SUPABASE_CERTIFICATES_BUCKET', 'certificates');
        const safeName = `${randomUUID()}.${ext}`;
        const objectPath = `${category}/${safeName}`;

        await this.uploadToBucket(bucket, objectPath, contentType, buffer, false);

        const supabaseUrl = this.getSupabaseUrl();
        const publicUrl =
            `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;

        return { path: objectPath, publicUrl, fileName: safeName };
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

        await this.uploadToBucket(bucket, objectPath, 'application/pdf', buffer, false);
        return objectPath;
    }

    /**
     * Читает шаблон/шрифт по сохранённому пути или старой публичной ссылке.
     * Скачивание выполняется сервером с service role key.
     */
    async download(pathOrUrl: string, category: 'template' | 'font'): Promise<Buffer> {
        if (!pathOrUrl) {
            throw new BadRequestException('Не указан путь к файлу сертификата.');
        }

        const bucket = this.config.get<string>('SUPABASE_CERTIFICATES_BUCKET', 'certificates');
        const objectPath = this.extractObjectPath(pathOrUrl, bucket, category);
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
        const endpoint =
            `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;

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

    private async downloadFromBucket(bucket: string, objectPath: string): Promise<Buffer> {
        const supabaseUrl = this.getSupabaseUrl();
        const serviceKey = this.getServiceKey();
        const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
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
            return pathOrUrl.replace(/^\/+/, '');
        }

        let url: URL;
        try {
            url = new URL(pathOrUrl);
        } catch {
            throw new BadRequestException('Некорректный адрес файла шаблона.');
        }

        const marker = `/object/public/${bucket}/`;
        const index = url.pathname.indexOf(marker);
        if (index < 0) {
            throw new BadRequestException(
                'Ссылка на шаблон или шрифт не относится к настроенному Supabase bucket.',
            );
        }

        const objectPath = decodeURIComponent(url.pathname.slice(index + marker.length));
        if (!objectPath.startsWith(`${category}/`)) {
            throw new BadRequestException('Путь к файлу имеет неверную категорию.');
        }
        return objectPath;
    }

    private getSupabaseUrl(): string {
        const value = this.config.get<string>('SUPABASE_URL');
        if (!value) {
            throw new InternalServerErrorException('Не настроен SUPABASE_URL.');
        }
        return value.replace(/\/+$/, '');
    }

    private getServiceKey(): string {
        const value = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
        if (!value) {
            throw new InternalServerErrorException('Не настроен SUPABASE_SERVICE_ROLE_KEY.');
        }
        return value;
    }
}
